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
  assert.equal(p.calls.length, 8);
  assert.equal(new Set(p.calls).size, 8);
  assert.equal(p.metric("views"), "80");
  assert.equal(p.metric("downloads"), "32");
  assert.equal(p.metric("ratio"), "40.0%");
  assert.ok(
    p
      .all(".paper-stats")
      .every((e) => e.textContent.includes("10 views · 4 downloads")),
  );
  assert.equal(p.all("#ra-table-body td")[1].textContent, "10");
  assert.equal(p.all(".ra-bar.views")[0].textContent, "10");
  assert.match(p.metric("updated"), /Live.*Last successful/);
  for (let i = 0; i < 5; i++) p.button.click();
  await p.done();
  assert.equal(p.calls.length, 16);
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
    assert.equal(p.calls.length, status === 403 ? 8 : 24);
    assert.deepEqual(
      p.delays.slice(0, 4),
      status === 403
        ? []
        : status === 429
          ? [3000, 3000, 3000, 3000]
          : [1000, 1000, 2000, 2000],
    );
    assert.equal(p.metric("papers"), "8");
    assert.equal(p.metric("views"), "—");
    assert.match(p.metric("updated"), /unavailable/);
    assert.equal(p.w.localStorage.length, 0);
  });
}
test("cold outage", async (t) => {
  const p = page(t, offline);
  await p.done();
  assert.equal(p.calls.length, 24);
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
  assert.equal(next.metric("papers"), "9");
  assert.equal(next.metric("views"), "80");
  const cached = page(t, offline, (w) => Object.assign(w.localStorage, cache));
  assert.equal(cached.calls.length, 0);
  cached.button.click();
  await cached.done();
  assert.equal(cached.metric("views"), "80");
  assert.deepEqual({ ...cached.w.localStorage }, cache);
  for (const k in cache)
    cache[k] = JSON.stringify({
      ...JSON.parse(cache[k]),
      time: Date.now() - 86400000,
    });
  const stale = page(t, offline, (w) => Object.assign(w.localStorage, cache));
  assert.equal(stale.metric("views"), "80");
  await stale.done();
  assert.equal(stale.calls.length, 24);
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
  assert.match(p.metric("updated"), /Partial coverage \(4\/8/);
  assert.equal(p.metric("views"), "—");
  assert.equal(p.w.localStorage.length, 4);
  assert.equal(p.all("#ra-table-body tr").length, 4);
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
  assert.equal(p.calls.length, 9);
  assert.deepEqual(p.delays, [1000]);
  assert.equal(p.metric("views"), "80");
});
