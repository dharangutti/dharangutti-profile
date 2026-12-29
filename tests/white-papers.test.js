import test from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { JSDOM } from "jsdom";

const read = (name) =>
  readFileSync(new URL("../white-papers." + name, import.meta.url), "utf8");
const html = read("html"),
  script = read("js");
const accessScript = readFileSync(new URL("../assets/js/zenodo-access.js", import.meta.url), "utf8");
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
    if (ms === 15000 || ms === 500) return setTimeout(fn, ms);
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
  w.eval(accessScript);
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
  assert.equal(p.calls.length, 10);
  assert.equal(new Set(p.calls).size, 10);
  assert.equal(p.metric("views"), "100");
  assert.equal(p.metric("downloads"), "40");
  assert.equal(p.metric("ratio"), "40.0%");
  assert.ok(
    p
      .all(".paper-item:not([data-zenodo-access]) .paper-stats")
      .every((e) => e.textContent.includes("10 views · 4 downloads")),
  );
  assert.equal(p.all("#ra-table-body td")[1].textContent, "10");
  assert.equal(p.all(".ra-bar.views")[0].textContent, "10");
  assert.match(p.metric("updated"), /Live.*Last successful/);
  for (let i = 0; i < 5; i++) p.button.click();
  await p.done();
  assert.equal(p.calls.length, 20);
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
    assert.equal(p.calls.length, status === 403 ? 10 : 30);
    assert.deepEqual(
      p.delays.slice(0, 4),
      status === 403
        ? []
        : status === 429
          ? [3000, 3000, 3000, 3000]
          : [1000, 1000, 2000, 2000],
    );
    assert.equal(p.metric("papers"), "10");
    assert.equal(p.metric("views"), "—");
    assert.match(p.metric("updated"), /unavailable/);
    assert.equal(p.w.localStorage.length, 0);
  });
}
test("a long Retry-After pauses retries without blocking the local PDF or other papers", async (t) => {
  let endCooldown;
  const p = page(t, id => id === "25670383"
    ? new Response(null, {status: 429, headers: {"Retry-After": "120"}})
    : success(), w => {
    const schedule = w.setTimeout;
    w.setTimeout = (fn, ms) => {
      if (ms > 60000) { endCooldown = fn; return; }
      return schedule(fn, ms);
    };
  });
  await p.done();
  const retry = p.all("#camel .pdf-status button")[0];
  assert.equal(retry.disabled, true);
  assert.equal(p.all("#camel .paper-download")[0].pathname, "/papers/CAMEL_Integrated_Concept_Paper.pdf");
  p.button.click();
  await p.done();
  assert.equal(p.calls.filter(id => id === "25670383").length, 1);
  assert.equal(p.calls.filter(id => id === "24356293").length, 2);
  endCooldown();
  assert.equal(retry.disabled, false);
});

test("cold outage", async (t) => {
  const p = page(t, offline);
  await p.done();
  assert.equal(p.calls.length, 30);
  assert.match(p.metric("chart"), /unavailable/);
});
test("cache, new record, failed refresh and expired outage", async (t) => {
  const first = page(t);
  await first.done();
  const cache = { ...first.w.localStorage };
  const next = page(
    t,
    (id) => id === "25670383" ? success(12, 0) : id === "999" ? success(0, 0) : success(),
    (w, all) => {
      Object.assign(w.localStorage, cache);
      const item = all("#engineering-metals")[0].cloneNode(true);
      item.querySelector(".paper-stats").dataset.zenodoRecord = "999";
      all("#paper-list-zenodo")[0].append(item);
    },
  );
  assert.match(next.metric("updated"), /Cached/);
  await next.done();
  assert.deepEqual(next.calls, ["25747766", "25670383", "24356293", "22841760", "22727729", "999"]);
  assert.equal(next.metric("papers"), "11");
  assert.equal(next.metric("views"), "102");
  const cached = page(t, offline, (w) => Object.assign(w.localStorage, cache));
  await cached.done();
  assert.deepEqual([...new Set(cached.calls)], ["25747766", "25670383", "24356293", "22841760", "22727729"]);
  cached.button.click();
  await cached.done();
  assert.equal(cached.metric("views"), "100");
  assert.deepEqual({ ...cached.w.localStorage }, cache);
  for (const k in cache)
    cache[k] = JSON.stringify({
      ...JSON.parse(cache[k]),
      time: Date.now() - 86400000,
    });
  const stale = page(t, offline, (w) => Object.assign(w.localStorage, cache));
  assert.equal(stale.metric("views"), "100");
  await stale.done();
  assert.equal(stale.calls.length, 30);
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
  assert.match(p.metric("updated"), /Partial coverage \(6\/10/);
  assert.equal(p.metric("views"), "—");
  assert.equal(p.w.localStorage.length, 6);
  assert.equal(p.all("#ra-table-body tr").length, 6);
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
  assert.equal(p.calls.length, 11);
  assert.deepEqual(p.delays, [1000]);
  assert.equal(p.metric("views"), "100");
});

test("the combined library sorts both sources and keeps direct PDF access for all open papers", async (t) => {
  const p = page(t);
  await p.done();
  const items = () => p.all("#paper-list > .paper-item");
  const dates = () => items().map((item) => item.querySelector("time").dateTime);
  assert.equal(items().length, 13);
  assert.equal(items()[0].id, "manta");
  assert.deepEqual(dates(), [...dates()].sort().reverse());
  assert.equal(items()[4].id, "efficient-connectivity");
  for (const item of items()) {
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
  assert.equal(visible().length, 13);
  assert.equal(p.w.document.activeElement, search);
  assert.ok(p.all(".results-info")[0].hidden);
  assert.ok(p.all(".ra-summary")[0].hidden);
  assert.equal(p.all("#topic-counts a").length, 6);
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
  assert.equal(items.length, 10);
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

test("MANTA v1.1 has one matching citation, licensed PDF and verified Zenodo download", async (t) => {
  const filename = "MANTA_Concept_Paper_v1.1.pdf";
  const record = "https://zenodo.org/records/25747766";
  const doi = "https://doi.org/10.5281/zenodo.25747766";
  const p = page(t, id => id === "25747766" ? Response.json({
    id, access: {files: "public"}, files: {entries: {[filename]: {key: filename}}},
    parent: {id: "25747765"}, stats: {all_versions: {views: 10, downloads: 4}},
  }) : success());
  await p.done();
  const [item] = p.all("#manta");
  const find = selector => item.querySelector(selector);
  assert.deepEqual(p.all('[data-zenodo-record="25747766"]'), [find(".paper-stats")]);
  assert.equal(find(".paper-title").href, doi);
  assert.equal(find(".zenodo-record").href, record);
  assert.equal(find("time").dateTime, "2026-12-29");
  assert.match(find(".paper-meta").textContent, /Working paper · v1\.1 · CC BY-NC-ND 4\.0/);
  assert.equal(find(".read").pathname, "/papers/" + filename);
  assert.equal(find(".paper-download").href, record + "/files/" + filename + "?download=1");
  const bytes = readFileSync(new URL("../papers/" + filename, import.meta.url));
  assert.equal(createHash("md5").update(bytes).digest("hex"), "ec27c9cacdae5c82d3233bec2fd76c8f");

  const graph = JSON.parse(p.all('script[type="application/ld+json"]')[0].textContent)["@graph"];
  const articles = graph.filter(entry => entry.identifier === doi);
  assert.equal(articles.length, 1);
  const [article] = articles;
  assert.equal(article.headline, find(".paper-title").textContent);
  assert.equal(article.author.name, "Anup Jayant Dharangutti");
  assert.equal(article.author.sameAs, find('a[href*="orcid.org"]').href);
  assert.equal(article.datePublished, find("time").dateTime);
  assert.equal(article.version, "v1.1");
  assert.equal(article.exampleOfWork["@id"], "https://doi.org/10.5281/zenodo.25747765");
  assert.equal(article.license, find('a[rel="license"]').href);
  assert.equal(article.encoding.contentUrl, find(".paper-download").href);
  assert.equal(article.description, find(".paper-description").textContent.trim().replace(/\s+/g, " "));
  assert.match(article.description, /experimental mineral recovery/);
  assert.match(article.description, /has not undergone sea trials/);
});

test("CAMEL retains its citation, license and site copy when Zenodo is offline", async (t) => {
  const p = page(t, offline);
  await p.done();
  const doc = p.w.document;
  const camel = doc.querySelector("#camel");
  const record = "https://zenodo.org/records/25670383";
  const doi = "https://doi.org/10.5281/zenodo.25670383";
  const concept = "https://doi.org/10.5281/zenodo.25634828";
  const local = "/papers/CAMEL_Integrated_Concept_Paper.pdf";
  assert.equal(camel.querySelector("time").dateTime, "2026-12-26");
  assert.match(camel.querySelector(".paper-meta").textContent, /Working paper · v2 · CC BY-NC-ND 4.0/);
  assert.equal(camel.querySelector(".paper-title").href, doi);
  for (const selector of [".cover", ".read", ".paper-download"]) {
    assert.equal(camel.querySelector(selector).getAttribute("href"), local);
  }
  assert.equal(camel.querySelector(".version-note a").href, concept);
  assert.match(camel.querySelector(".pdf-status").textContent, /Local PDFs/);
  assert.equal(camel.querySelector(".pdf-status button").disabled, false);
  const article = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)["@graph"]
    .find(entry => entry.identifier === doi);
  assert.equal(article.identifier, doi);
  assert.equal(article.sameAs, record);
  assert.equal(article.isAccessibleForFree, true);
  assert.equal(article.license, "https://creativecommons.org/licenses/by-nc-nd/4.0/");
  assert.equal(article.version, "2");
  assert.equal(article.datePublished, "2026-12-26");
  assert.equal(article.exampleOfWork["@id"], concept);
  assert.equal(article.description, p.all("#camel .paper-description").map(el =>
    el.textContent.trim().replace(/\s+/g, " ")).join(" "));
  assert.deepEqual(article.hasPart.map(part => new URL(part.url).pathname),
    p.all("#camel .read").map(link => link.pathname));
  const search = doc.querySelector("#search");
  for (const query of ["25634828 thermal", "10.5281/zenodo.25634829", "10.5281/zenodo.25670383",
    "CAMEL Integrated Concept Paper", "Distributed Reactive Mesh Power Chip"]) {
    search.value = query;
    search.dispatchEvent(new p.w.Event("input"));
    assert.deepEqual(p.all("#paper-list > li:not([hidden])"), [camel], query);
  }
});

// Exercise future Zenodo-only papers without removing the real local fallback.
function remoteOnly(t, respond, setup) {
  return page(t, respond, (w, all) => {
    const item = all("#camel")[0];
    item.dataset.zenodoAccess = "unknown";
    item.querySelector(".paper-meta strong").outerHTML = '<strong class="access-label"></strong>';
    item.querySelector(".paper-documents").remove();
    item.querySelector(".paper-actions").insertAdjacentHTML("afterbegin",
      '<a class="view-record" href="https://zenodo.org/records/25670383">View Zenodo Record</a>');
    item.querySelector(".paper-actions").insertAdjacentHTML("afterend",
      '<p class="access-notice"><span></span><a href="/contact.html">contact the author</a>.</p>');
    setup?.(w, all);
  });
}

test("restricted views count, but downloads and ratios include only open papers", async (t) => {
  const p = remoteOnly(t, (id) => id === "25670383" ? Response.json({
    access: {record: "public", files: "restricted"},
    files: [{key: "private.pdf"}],
    stats: {views: 25, downloads: 9999},
  }) : success());
  await p.done();
  assert.equal(p.metric("papers"), "10");
  assert.equal(p.metric("views"), "115");
  assert.match(p.all("#camel .access-label")[0].textContent, /Restricted PDF/);
  assert.match(p.all("#camel .access-notice")[0].textContent, /under restricted access/);
  assert.equal(p.all("#camel .paper-download, #camel .read").length, 0);
  assert.equal(p.metric("downloads"), "36");
  assert.equal(p.metric("ratio"), "40.0%");
  assert.match(p.all("#camel .paper-stats")[0].textContent, /^Zenodo: 25 views · Live$/);
  assert.equal(p.all(".ra-bar.views").length, 10);
  assert.equal(p.all(".ra-bar.downloads").length, 9);
  assert.equal(p.all(".ra-bar.views")[0].style.width, "100%");
  const row = p.all("#ra-table-body tr")[0];
  assert.match(row.cells[0].textContent, /CAMEL/);
  assert.deepEqual([...row.cells].slice(1).map((td) => td.textContent), ["25", "Restricted", "—"]);
  const cache = { ...p.w.localStorage };
  const key = "zenodo:totals:v1:25670383";
  assert.equal(JSON.parse(cache[key]).downloads, null);
  cache[key] = JSON.stringify({ ...JSON.parse(cache[key]), restricted: false, downloads: 9999 });
  const cached = remoteOnly(t, offline, (w) => Object.assign(w.localStorage, cache));
  await cached.done();
  assert.deepEqual([...new Set(cached.calls)], ["25747766", "25670383", "24356293", "22841760", "22727729"]);
  assert.equal(cached.metric("downloads"), "36");
  assert.doesNotMatch(cached.all("#camel .paper-stats")[0].textContent, /downloads/);
});

test("Zenodo can omit restricted download counts and mark other files as restricted", async (t) => {
  const p = remoteOnly(t, (id) => {
    if (id === "25670383") return Response.json({access: {files: "restricted"}, stats: {all_versions: {views: 2}}});
    if (id === "25094461") return Response.json({
      access: { files: "restricted" }, stats: { views: 6, downloads: 99 },
    });
    return success();
  });
  await p.done();
  assert.equal(p.metric("views"), "88");
  assert.equal(p.metric("downloads"), "32");
  assert.equal(p.metric("ratio"), "40.0%");
  assert.equal(p.all(".ra-bar.downloads").length, 8);
});

const publicCamel = {
  id: 25670383,
  metadata: { access_right: "open", license: { id: "cc-by-nc-nd-4.0" } },
  files: [{key: "CAMEL paper.pdf", links: { self: "https://example.org/wrong.pdf" }}],
  stats: {views: 25, downloads: 7},
};

test("open Zenodo files enable the standard controls and metrics until access changes", async (t) => {
  let record = publicCamel;
  const p = remoteOnly(t, (id, options) => {
    assert.equal(options.credentials, "omit");
    return id === "25670383" ? Response.json(record) : success();
  });
  await p.done();
  const item = p.all("#camel")[0];
  const find = (selector) => item.querySelector(selector);
  const article = () => JSON.parse(p.all('script[type="application/ld+json"]')[0].textContent)["@graph"]
    .find(entry => entry.identifier === "https://doi.org/10.5281/zenodo.25670383");
  const reader = "https://zenodo.org/records/25670383/preview/CAMEL%20paper.pdf?include_deleted=0";
  const download = "https://zenodo.org/records/25670383/files/CAMEL%20paper.pdf?download=1";
  assert.equal(item.dataset.zenodoAccess, "open");
  assert.match(find(".paper-meta").textContent, /CC BY-NC-ND 4.0 · Open access/);
  assert.equal(find(".read").href, reader);
  assert.equal(find(".cover").href, reader);
  assert.equal(find(".paper-download").href, download);
  assert.equal(find(".paper-download").download, "CAMEL paper.pdf");
  assert.ok(find(".view-record").hidden && find(".access-notice").hidden);
  assert.equal(article().isAccessibleForFree, true);
  assert.equal(article().license, "https://creativecommons.org/licenses/by-nc-nd/4.0/");
  assert.equal(p.metric("downloads"), "43");
  assert.equal(p.metric("ratio"), "37.4%");
  assert.match(find(".paper-stats").textContent, /25 views · 7 downloads/);
  assert.equal(p.all(".ra-bar.downloads").length, 10);
  const search = p.all("#search")[0];
  search.value = "CAMEL open access";
  search.dispatchEvent(new p.w.Event("input"));
  assert.deepEqual(p.all("#paper-list > li:not([hidden])"), [item]);
  const cache = { ...p.w.localStorage };

  record = { ...record, access: {files: "restricted"} };
  p.button.click();
  await p.done();
  assert.equal(find(".read, .paper-download, [download]"), null);
  assert.equal(find(".cover").href, "https://zenodo.org/records/25670383");
  assert.equal(find(".view-record").hidden, false);
  assert.equal(find(".access-notice").hidden, false);
  assert.equal(article().isAccessibleForFree, false);
  assert.equal(item.hidden, true);
  assert.equal(p.metric("downloads"), "36");

  const stale = remoteOnly(t, offline, (w) => Object.assign(w.localStorage, cache));
  await stale.done();
  assert.equal(stale.all("#camel .paper-download, #camel .read").length, 0);
  assert.equal(stale.metric("downloads"), "36");
  assert.doesNotMatch(stale.all("#camel .paper-stats")[0].textContent, /downloads/);
});

test("nested public file metadata works without statistics or an open license inference", async (t) => {
  const p = remoteOnly(t, (id) => id === "25670383" ? Response.json({
    access: {files: "public", record: "public", status: "open"},
    files: {entries: {pdf: {key: "paper.PDF"}, data: {key: "data.csv"}}},
  }) : success());
  await p.done();
  assert.equal(p.all("#camel .paper-download")[0].download, "paper.PDF");
  assert.equal(p.metric("downloads"), "—");
});

test("unverified, private, embargoed, ambiguous or malformed file metadata never grants access", async (t) => {
  let record;
  const p = remoteOnly(t, (id) => id === "25670383" ? Response.json(record || {}) : success());
  await p.done();
  for (const overrides of [
    { metadata: { license: {id: "cc-by-4.0"} }, access: {record: "public"} },
    { id: 123 },
    { access: {embargo: {active: true}} },
    { metadata: {access_right: "closed"} },
    { files: [] }, { files: [{key: "doc.txt"}] },
    { files: [{key: "a.pdf"}, {key: "b.pdf"}] },
    { files: [{key: "../other.pdf"}] },
    { files: [{key: "hidden.pdf", access: {hidden: true}}] },
    { files: [{key: "secret.pdf", access: {status: "restricted"}}] },
  ]) {
    record = { ...publicCamel, ...overrides };
    p.button.click();
    await p.done();
    assert.equal(p.all("#camel .paper-download, #camel .read, #camel [href*='/files/']").length, 0);
    assert.equal(p.all("#camel .view-record")[0].hidden, false);
  }
});

test("all 13 local copies stay readable and downloadable throughout a Zenodo outage", async (t) => {
  const p = page(t, () => new Response(null, {status: 503}));
  await p.done();
  const papers = p.all("#paper-list .paper-item");
  assert.equal(papers.length, 13);
  for (const item of papers) {
    const local = item.querySelector(".read").pathname;
    assert.match(local, /^\/papers\/.+\.pdf$/i);
    assert.equal(item.querySelector(".cover").pathname, local);
    assert.equal(item.querySelector(".paper-download").pathname, local);
    assert.equal(readFileSync(new URL(".." + local, import.meta.url)).subarray(0, 5).toString(), "%PDF-");
  }
  assert.equal(p.all(".pdf-status:not([hidden]) button").length, 5);
  assert.equal(p.all(".ra-footer.warning").length, 1);
  assert.match(p.all("#collection-size")[0].textContent, /13 papers across 6 topics, including 10 archived on Zenodo/);
});

test("each cover resolves to its own inline symbol without shadowing a paper anchor", () => {
  const sprite = readFileSync(new URL("../assets/images/paper-covers.svg", import.meta.url), "utf8");
  const doc = JSDOM.fragment(html.replace("{% include_relative assets/images/paper-covers.svg %}", sprite));
  const uses = doc.querySelectorAll(".paper-item .cover use");
  const targets = new Set([...uses].map(use => use.getAttribute("href")));
  assert.equal(targets.size, doc.querySelectorAll(".paper-item").length);
  for (const href of targets) {
    assert.match(href, /^#cover-/);
    assert.equal(doc.querySelectorAll(href).length, 1);
    assert.ok(doc.querySelector(href).matches("symbol"));
  }
});

test("a new file restriction removes cached downloads even with missing stats", async (t) => {
  let record = publicCamel;
  const p = page(t, id => id === "25670383" ? Response.json(record) : success());
  await p.done();
  const key = "zenodo:totals:v1:25670383";
  const before = JSON.parse(p.w.localStorage.getItem(key));
  assert.equal(before.downloads, 7);
  record = { ...publicCamel, stats: undefined, files: [{key: "paper.pdf", access: {status: "restricted"}}] };
  p.button.click();
  await p.done();
  assert.deepEqual(JSON.parse(p.w.localStorage.getItem(key)), {...before, restricted: true, downloads: null});
  assert.equal(p.metric("downloads"), "36");
  assert.equal(p.all("#camel .paper-download")[0].pathname, "/papers/CAMEL_Integrated_Concept_Paper.pdf");
});

test("a single retry restores the original Zenodo download without repeating other requests", async (t) => {
  let ready = false;
  const p = page(t, id => {
    if (!ready) return new Response(null, {status: 403});
    return Response.json({id, metadata: {access_right: "open"},
      files: [{key: "AURORA-LEO-research-paper.pdf"}], stats: {views: 14, downloads: 8}});
  });
  await p.done();
  ready = true;
  const button = p.all("#aurora-leo .pdf-status button")[0];
  const download = p.all("#aurora-leo .paper-download")[0];
  assert.equal(download.pathname, "/papers/AURORA-LEO-research-paper.pdf");
  button.click();
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(p.calls.slice(10), ["24356293"]);
  assert.equal(download.href, download.dataset.zenodoDownload);
  assert.equal(p.all("#aurora-leo .pdf-status")[0].hidden, true);
  assert.match(p.all("#aurora-leo .paper-stats")[0].textContent, /14 views · 8 downloads/);
  assert.equal(p.all("#camel .pdf-status")[0].hidden, false);
});

test("papers without a local copy can retry after failure and recover even without stats", async (t) => {
  let available = false;
  const p = remoteOnly(t, id => id !== "25670383" ? success() : available
    ? Response.json({...publicCamel, stats: undefined}) : new Response(null, {status: 403}));
  await p.done();
  const panel = p.all("#camel .pdf-status.warning")[0];
  assert.match(panel.textContent, /couldn’t verify PDF access/);
  assert.equal(p.all("#camel .paper-download").length, 0);
  available = true;
  panel.querySelector("button").click();
  await new Promise(resolve => setImmediate(resolve));
  assert.ok(panel.hidden);
  assert.match(p.all("#camel .paper-download")[0].href, /zenodo.org.*download=1/);
  assert.equal(p.metric("downloads"), "—");
});

test("a delayed request displays checking status, then restores the local copy on restriction", async (t) => {
  let finish;
  const checks = [];
  const p = page(t, id => id === "25670383" ? new Promise(resolve => { finish = resolve; }) : success(),
    (w) => {
      const schedule = w.setTimeout;
      w.setTimeout = (fn, ms) => {
        if (ms === 500) { checks.push(fn); return; }
        return schedule(fn, ms);
      };
    });
  await Promise.resolve();
  const panel = p.all("#camel .pdf-status")[0];
  assert.ok(panel.hidden);
  for (const check of checks) check();
  assert.match(panel.textContent, /Checking Zenodo/);
  finish(Response.json({access: {files: "restricted"}, stats: {views: 1, downloads: 900}}));
  await p.done();
  assert.ok(panel.hidden);
  assert.equal(p.all("#camel .paper-download")[0].pathname, "/papers/CAMEL_Integrated_Concept_Paper.pdf");
  assert.equal(p.metric("downloads"), "36");
});

const conceptPDF = "CAMEL_Integrated_Concept_Paper.pdf";
const extensionPDF = "CAMEL_Distributed_Reactive_Mesh_Power_Chip_Enhanced.pdf";

test("CAMEL v2 keeps both verified PDFs available without a Zenodo request", () => {
  const doc = JSDOM.fragment(html);
  const rows = doc.querySelectorAll("#camel .paper-documents li");
  assert.equal(rows.length, 2);
  const checksums = [
    [conceptPDF, "aba2393111d5352773e21615537c1a19"],
    [extensionPDF, "abefd63b8a8798ffc7597346051d3690"],
  ];
  rows.forEach((row, i) => {
    const [name, md5] = checksums[i];
    assert.equal(row.querySelector(".read").getAttribute("href"), "/papers/" + name);
    assert.equal(row.querySelector(".paper-download").getAttribute("href"), "/papers/" + name);
    assert.equal(row.querySelector(".paper-download").download, name);
    const bytes = readFileSync(new URL("../papers/" + name, import.meta.url));
    assert.equal(createHash("md5").update(bytes).digest("hex"), md5);
  });
});

test("CAMEL has one stable link, a default v2 citation and two version-specific citations", async (t) => {
  const p = page(t, offline);
  await p.done();
  const [item] = p.all("#camel");
  const toggle = item.querySelector(".toggle-versions");
  const history = item.querySelector(".version-history");
  assert.equal(toggle.getAttribute("aria-controls"), history.id);
  assert.ok(history.hidden);
  toggle.click();
  assert.equal(toggle.getAttribute("aria-expanded"), "true");
  assert.equal(history.hidden, false);
  assert.ok(item.querySelector(".paper-abstract").hidden);
  const citations = [];
  p.w.navigator.clipboard = {writeText: value => citations.push(value)};
  item.querySelector(".paper-actions .copy-bibtex").click();
  for (const button of history.querySelectorAll(".copy-bibtex")) button.click();
  assert.equal(citations.length, 3);
  assert.equal(citations[0], citations[1]);
  assert.match(citations[1], /version = \{2\}[^]*doi = \{10\.5281\/zenodo\.25670383\}/);
  assert.match(citations[2], /version = \{1\}[^]*doi = \{10\.5281\/zenodo\.25634829\}/);
  assert.deepEqual(p.all("#camel .version-history a").map(a => a.href),
    ["25670383", "25634829", "25634828"].map(id => "https://doi.org/10.5281/zenodo." + id));
  item.querySelector(".share").click();
  assert.equal(citations[3], "https://www.dharangutti.in/white-papers.html#camel");
});

test("named files resolve independently and all-version totals count CAMEL only once", async (t) => {
  let files = {entries: {a: {key: extensionPDF}, b: {key: conceptPDF}}};
  const p = page(t, id => id !== "25670383" ? success() : Response.json({
    id, parent: {id: "25634828"}, access: {files: "public"}, files,
    stats: {all_versions: {views: 23, downloads: 7}, this_version: {views: 2, downloads: 1}},
  }));
  await p.done();
  assert.equal(p.calls.filter(id => id === "25670383").length, 1);
  assert.ok(!p.calls.includes("25634829"));
  assert.equal(p.metric("papers"), "10");
  assert.equal(p.metric("views"), "113");
  assert.equal(p.metric("downloads"), "43");
  const [original, extension] = p.all("#camel .paper-download");
  const base = "https://zenodo.org/records/25670383/files/";
  assert.equal(original.href, base + conceptPDF + "?download=1");
  assert.equal(extension.href, base + extensionPDF + "?download=1");
  assert.ok(p.all("#camel .read").every(a => a.pathname.startsWith("/papers/")));
  for (const extra of [
    [{key: "unknown.pdf"}],
    [{key: extensionPDF}, {key: extensionPDF}],
    [{key: extensionPDF, mimetype: "text/html"}],
    [{key: extensionPDF, access: {hidden: true}}],
  ]) {
    files = [{key: conceptPDF}, ...extra];
    p.button.click();
    await p.done();
    assert.equal(original.href, base + conceptPDF + "?download=1");
    assert.equal(extension.pathname, "/papers/" + extensionPDF);
  }
  assert.equal(p.metric("downloads"), "36");
});
