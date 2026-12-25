import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const read = (name) =>
  readFileSync(new URL("../white-papers." + name, import.meta.url), "utf8");
const html = read("html"),
  script = read("js");
const success = (views = 10, downloads = 4, conceptrecid) =>
  Response.json({
    conceptrecid,
    stats: { views, downloads, unique_views: 1, version_views: 2 },
  });
const offline = () => {
  throw new TypeError("Offline");
};

function page(t, respond = () => success(), setup = () => {}) {
  const { window: w } = new JSDOM(html, {
    url: "https://example.org/",
    runScripts: "outside-only",
  });
  t.after(() => w.close());
  const doc = w.document;
  const all = (q) => [...doc.querySelectorAll(q)];
  const button = doc.getElementById("ra-refresh");
  const metric = (id) => doc.getElementById("ra-" + id).textContent;
  const calls = [],
    delays = [];
  let active = 0,
    peak = 0;
  w.fetch = async (url, options) => {
    const id = url.split("/").pop();
    calls.push(id);
    peak = Math.max(peak, ++active);
    try {
      await Promise.resolve();
      return await respond(id, options);
    } finally {
      active--;
    }
  };
  w.setTimeout = (fn, ms) => {
    if (ms === 15000) return setTimeout(fn, ms);
    delays.push(ms);
    queueMicrotask(fn);
  };
  w.clearTimeout = clearTimeout;
  setup(w, all);
  const done = async () => {
    for (let i = 0; i < 20 && button.disabled; i++)
      await new Promise((resolve) => setImmediate(resolve));
    assert.equal(button.disabled, false);
  };
  w.eval(script);
  return { w, metric, all, button, calls, delays, done, peak: () => peak };
}
test("one request per ID, two workers, total counters throughout and refresh guard", async (t) => {
  const p = page(t, undefined, (_, all) =>
    all("#paper-list-zenodo li")[0].after(
      all("#paper-list-zenodo li")[0].cloneNode(true),
    ),
  );
  await p.done();
  assert.equal(p.peak(), 2);
  assert.equal(p.calls.length, 9);
  assert.equal(new Set(p.calls).size, 9);
  assert.equal(p.metric("views"), "90");
  assert.equal(p.metric("downloads"), "32");
  assert.equal(p.metric("ratio"), "40.0%");
  assert.ok(
    p
      .all(".paper-item:not([data-access=restricted]) .paper-stats")
      .every((e) => e.textContent.includes("10 views · 4 downloads")),
  );
  assert.equal(p.all("#ra-table-body td")[1].textContent, "10");
  assert.equal(p.all(".ra-bar.views")[0].textContent, "10");
  assert.match(p.metric("updated"), /Live.*Last successful/);
  for (let i = 0; i < 5; i++) p.button.click();
  await p.done();
  assert.equal(p.calls.length, 18);
  let copied;
  p.w.navigator.clipboard = {
    writeText: (text) => {
      copied = text;
    },
  };
  const btn = p.all(".copy-bibtex")[0];
  btn.click();
  assert.equal(copied, btn.dataset.bibtex);
});
for (const status of [429, 503, 403]) {
  test("HTTP " + status, async (t) => {
    const p = page(
      t,
      () =>
        new Response(null, {
          status,
          headers: status === 429 ? { "Retry-After": "3" } : {},
        }),
    );
    await p.done();
    assert.equal(p.calls.length, status === 403 ? 9 : 27);
    assert.deepEqual(
      p.delays.slice(0, 4),
      status === 403
        ? []
        : status === 429
          ? [3000, 3000, 3000, 3000]
          : [1000, 1000, 2000, 2000],
    );
    assert.equal(p.metric("papers"), "9");
    assert.equal(p.metric("views"), "—");
    assert.match(p.metric("updated"), /unavailable/);
    assert.equal(p.w.localStorage.length, 0);
  });
}
test("cold outage", async (t) => {
  const p = page(t, offline);
  await p.done();
  assert.equal(p.calls.length, 27);
  assert.match(p.metric("chart"), /unavailable/);
});
test("cache, new record, failed refresh and expired outage", async (t) => {
  const first = page(t);
  await first.done();
  const cache = { ...first.w.localStorage };
  const next = page(
    t,
    () => success(0, 0),
    (w, all) => {
      Object.assign(w.localStorage, cache);
      const item = all("#paper-list-zenodo li")[0].cloneNode(true);
      item.querySelector(".paper-stats").dataset.zenodoRecord = "999";
      all("#paper-list-zenodo")[0].append(item);
    },
  );
  assert.match(next.metric("updated"), /Cached/);
  await next.done();
  assert.deepEqual(next.calls, ["999"]);
  assert.equal(next.metric("papers"), "10");
  assert.equal(next.metric("views"), "90");
  const cached = page(t, offline, (w) => Object.assign(w.localStorage, cache));
  assert.equal(cached.calls.length, 0);
  cached.button.click();
  await cached.done();
  assert.equal(cached.metric("views"), "90");
  assert.deepEqual({ ...cached.w.localStorage }, cache);
  for (const k in cache)
    cache[k] = JSON.stringify({
      ...JSON.parse(cache[k]),
      time: Date.now() - 86400000,
    });
  const stale = page(t, offline, (w) => Object.assign(w.localStorage, cache));
  assert.equal(stale.metric("views"), "90");
  await stale.done();
  assert.equal(stale.calls.length, 27);
  assert.match(stale.metric("updated"), /Stale.*Could not update/);
  assert.deepEqual({ ...stale.w.localStorage }, cache);
});
test("partial data excludes missing and malformed stats, retains zeros", async (t) => {
  let i = 0;
  const p = page(
    t,
    () =>
      [
        Response.json({}),
        Response.json({ stats: { views: null, downloads: 2 } }),
        new Response("{"),
        new Response(null, { status: 403 }),
      ][i++] || success(0, 0),
  );
  await p.done();
  assert.match(p.metric("updated"), /Partial coverage \(5\/9/);
  assert.equal(p.metric("views"), "—");
  assert.equal(p.w.localStorage.length, 5);
  assert.equal(p.all("#ra-table-body tr").length, 5);
  assert.equal(p.all("#ra-table-body td")[1].textContent, "0");
});
test("versions share cumulative counts, corrupt storage ignored", async (t) => {
  const p = page(
    t,
    () => success(10, 4, "123"),
    (w, all) => {
      for (const el of all(".paper-stats"))
        w.localStorage.setItem(
          "zenodo:totals:v1:" + el.dataset.zenodoRecord,
          "{",
        );
    },
  );
  await p.done();
  assert.equal(p.metric("views"), "10");
  assert.equal(p.all(".ra-chart-item").length, 1);
});
test("blocked storage and legitimate zeros", async (t) => {
  const p = page(
    t,
    () => success(0, 0),
    (w) =>
      Object.defineProperty(w, "localStorage", {
        get() {
          throw Error("blocked");
        },
      }),
  );
  await p.done();
  assert.equal(p.metric("views"), "0");
  assert.equal(p.metric("downloads"), "0");
  assert.equal(p.metric("ratio"), "—");
});

test("a 15-second abort retries just the timed-out record", async (t) => {
  let first = true;
  let expire;
  const p = page(
    t,
    (_id, { signal }) => {
      if (!first) return success();
      first = false;
      return new Promise((_, reject) =>
        signal.addEventListener("abort", () => reject(signal.reason)),
      );
    },
    (w) => {
      const schedule = w.setTimeout;
      w.setTimeout = (fn, ms) => {
        if (ms === 15000 && !expire) {
          expire = fn;
          return;
        }
        return schedule(fn, ms);
      };
    },
  );
  await Promise.resolve();
  expire();
  await p.done();
  assert.equal(p.calls.length, 10);
  assert.deepEqual(p.delays, [1000]);
  assert.equal(p.metric("views"), "90");
});

test("the combined library sorts both sources and keeps direct PDF access for all open papers", async (t) => {
  const p = page(t);
  await p.done();
  const items = () => p.all("#paper-list > .paper-item");
  const dates = () => items().map((item) => item.querySelector("time").dateTime);
  assert.equal(items().length, 12);
  assert.equal(items()[0].id, "camel");
  assert.deepEqual(dates(), [...dates()].sort().reverse());
  assert.equal(items()[3].id, "efficient-connectivity");
  for (const item of items().slice(1)) {
    const path = item.querySelector(".read").getAttribute("href");
    assert.match(path, /^\/papers\/.+\.pdf$/i);
    assert.equal(item.querySelector(".cover").getAttribute("href"), path);
  }
  const sort = p.all("#sort")[0];
  sort.value = "old";
  sort.dispatchEvent(new p.w.Event("change"));
  assert.deepEqual(dates(), [...dates()].sort());
  sort.value = "title";
  sort.dispatchEvent(new p.w.Event("change"));
  const titles = p.all("#paper-list .paper-title").map((el) => el.textContent);
  assert.deepEqual(titles, [...titles].sort((a, b) => a.localeCompare(b, "en")));
});

test("search combines DOI, abstract terms and topic, with an empty state and reset", async (t) => {
  const p = page(t, offline);
  await p.done();
  const search = p.all("#search")[0];
  const topic = p.all("#topic")[0];
  const visible = () => p.all("#paper-list > li:not([hidden])");
  search.value = "10.5281/zenodo.25094461 COPPER";
  search.dispatchEvent(new p.w.Event("input"));
  assert.deepEqual(visible().map((item) => item.id), ["engineering-metals"]);
  topic.value = "Energy";
  topic.dispatchEvent(new p.w.Event("change"));
  assert.equal(visible().length, 0);
  assert.match(p.all("#matches")[0].textContent, /No papers found/);
  p.all("#clear")[0].click();
  assert.equal(visible().length, 12);
  assert.equal(p.w.document.activeElement, search);
  assert.ok(p.all(".results-info")[0].hidden);
  assert.ok(p.all(".ra-summary")[0].hidden);
  assert.equal(p.all("#topic-counts a").length, 5);
  p.all("#topic-counts a").find((a) => a.textContent.startsWith("Energy")).click();
  assert.equal(visible().length, 4);
  assert.equal(topic.value, "Energy");
});

test("paper links resolve to the canonical page and reveal filtered papers", async (t) => {
  const p = page(t);
  await p.done();
  const paper = p.all("#aurora-leo")[0];
  const toggle = paper.querySelector(".toggle-abstract");
  const abstract = p.w.document.getElementById(toggle.getAttribute("aria-controls"));
  assert.equal(abstract.hidden, true);
  toggle.click();
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.equal(abstract.hidden, false);
  let copied;
  p.w.navigator.clipboard = { writeText: (value) => { copied = value; } };
  paper.querySelector(".share").click();
  assert.equal(copied, "https://www.dharangutti.in/white-papers.html#aurora-leo");
  const search = p.all("#search")[0];
  search.value = "copper";
  search.dispatchEvent(new p.w.Event("input"));
  assert.ok(paper.hidden);
  for (const id of ["research-analytics", "aurora-leo"]) {
    p.w.history.replaceState(null, "", "#" + id);
    p.w.dispatchEvent(new p.w.HashChangeEvent("hashchange"));
    assert.equal(p.all("#research-analytics")[0].hidden, id !== "research-analytics");
  }
  assert.equal(p.all("#publications")[0].hidden, false);
  assert.equal(paper.hidden, false);
});

test("each DOI badge and Zenodo icon point to the paper's own record", () => {
  const doc = new JSDOM(html).window.document;
  const items = doc.querySelectorAll("#paper-list-zenodo .paper-item");
  assert.equal(items.length, 9);
  for (const item of items) {
    const id = item.querySelector(".paper-stats").dataset.zenodoRecord;
    const doi = "10.5281/zenodo." + id;
    const badge = item.querySelector(".paper-info .doi-badge");
    const icon = item.querySelector(".paper-info .zenodo-record");
    assert.equal(badge.textContent.trim(), "DOI " + doi);
    assert.equal(badge.href, "https://doi.org/" + doi);
    assert.equal(badge.href, item.querySelector(".paper-title").href);
    assert.ok(item.querySelector(".copy-bibtex").dataset.bibtex.includes(doi));
    assert.equal(icon.href, "https://zenodo.org/records/" + id);
    assert.equal(icon.querySelector("img").alt, "Zenodo");
    assert.equal(icon.target, "_blank");
  }
  assert.equal(doc.querySelectorAll("#paper-list-local .record-links").length, 0);
});

test("CAMEL has a public citation, visible access notice and no file links", async (t) => {
  const p = page(t, offline);
  await p.done();
  const doc = p.w.document;
  const camel = doc.querySelector("#camel");
  const record = "https://zenodo.org/records/25634829";
  const doi = "https://doi.org/10.5281/zenodo.25634829";
  const concept = "https://doi.org/10.5281/zenodo.25634828";
  assert.equal(camel.dataset.access, "restricted");
  assert.equal(camel.querySelector("time").dateTime, "2026-12-25");
  assert.match(camel.querySelector(".paper-meta").textContent, /Working paper · v1 · CC BY-NC-ND 4.0 · Restricted PDF/);
  assert.equal(camel.querySelector(".paper-title").href, doi);
  assert.equal(camel.querySelector(".cover").href, record);
  const action = camel.querySelector(".view-record");
  assert.equal(action.href, record);
  assert.equal(action.textContent.trim(), "View Zenodo Record");
  assert.equal(camel.querySelector(".version-note a").href, concept);
  assert.equal(camel.querySelector('.read, .paper-download, [download], [href*=".pdf"], [href*="/files/"], iframe, embed, object'), null);
  const notice = camel.querySelector(".access-notice");
  assert.equal(notice.closest("[hidden]"), null);
  assert.match(notice.textContent, /under restricted access/);
  assert.equal(notice.querySelector("a").getAttribute("href"), "/contact.html");
  const [article] = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)["@graph"];
  assert.equal(article.identifier, doi);
  assert.equal(article.sameAs, record);
  assert.equal(article.isAccessibleForFree, false);
  assert.equal(article.license, "https://creativecommons.org/licenses/by-nc-nd/4.0/");
  assert.equal(article.description, camel.querySelector(".paper-description").textContent.trim().replace(/\s+/g, " "));
  const search = doc.querySelector("#search");
  search.value = "25634828 thermal";
  search.dispatchEvent(new p.w.Event("input"));
  assert.deepEqual(p.all("#paper-list > li:not([hidden])"), [camel]);
});

test("restricted views count, but downloads and ratios include only open papers", async (t) => {
  const p = page(t, (id) => id === "25634829" ? success(25, 9999) : success());
  await p.done();
  assert.equal(p.metric("papers"), "9");
  assert.equal(p.metric("views"), "105");
  assert.equal(p.metric("downloads"), "32");
  assert.equal(p.metric("ratio"), "40.0%");
  assert.match(p.all("#camel .paper-stats")[0].textContent, /^Zenodo: 25 views · Live$/);
  assert.equal(p.all(".ra-bar.views").length, 9);
  assert.equal(p.all(".ra-bar.downloads").length, 8);
  assert.equal(p.all(".ra-bar.views")[0].style.width, "100%");
  const row = p.all("#ra-table-body tr")[0];
  assert.match(row.cells[0].textContent, /CAMEL/);
  assert.deepEqual([...row.cells].slice(1).map((td) => td.textContent), ["25", "Restricted", "—"]);
  const cache = { ...p.w.localStorage };
  const key = "zenodo:totals:v1:25634829";
  assert.equal(JSON.parse(cache[key]).downloads, null);
  cache[key] = JSON.stringify({ ...JSON.parse(cache[key]), restricted: false, downloads: 9999 });
  const cached = page(t, offline, (w) => Object.assign(w.localStorage, cache));
  await cached.done();
  assert.equal(cached.calls.length, 0);
  assert.equal(cached.metric("downloads"), "32");
  assert.doesNotMatch(cached.all("#camel .paper-stats")[0].textContent, /downloads/);
});

test("Zenodo can omit restricted download counts and mark other files as restricted", async (t) => {
  const p = page(t, (id) => {
    if (id === "25634829") return Response.json({stats: {all_versions: {views: 2}}});
    if (id === "25094461") return Response.json({
      access: { files: "restricted" }, stats: { views: 6, downloads: 99 },
    });
    return success();
  });
  await p.done();
  assert.equal(p.metric("views"), "78");
  assert.equal(p.metric("downloads"), "28");
  assert.equal(p.metric("ratio"), "40.0%");
  assert.equal(p.all(".ra-bar.downloads").length, 7);
});
