import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { JSDOM } from "jsdom";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const html = read("index.html").replace(/^---[\s\S]*?---\r?\n/, "");
const script = read("assets/js/home-papers.js");
const accessScript = read("assets/js/zenodo-access.js");
const archive = read("white-papers.html");
const conceptPDF = "CAMEL_Integrated_Concept_Paper.pdf";
const extensionPDF = "CAMEL_Distributed_Reactive_Mesh_Power_Chip_Enhanced.pdf";

function home(t) {
  const { window } = new JSDOM(html, {
    url: "https://www.dharangutti.in/",
    runScripts: "outside-only",
  });
  t.after(() => window.close());
  return window;
}

async function loadPapers(t, response, record = {}) {
  const window = home(t);
  const list = window.document.querySelector("[data-paper-source]");
  const calls = [];
  window.fetch = async (url) => {
    calls.push(url);
    if (url === "/white-papers.html") return response;
    return typeof record === "function" ? record(url) : Response.json(record);
  };
  window.eval(accessScript);
  window.eval(script);
  assert.equal(list.hidden, false);
  assert.equal(list.getAttribute("aria-busy"), "true");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, response.ok
    ? ["/white-papers.html", ...["25747766", "25670383", "24356293"].map(id => "https://zenodo.org/api/records/" + id)]
    : ["/white-papers.html"]);
  assert.equal(list.getAttribute("aria-busy"), "false");
  return list;
}

test("navigation targets exist and public entry points omit Technology Horizons", (t) => {
  const { document } = home(t);
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    assert.ok(document.getElementById(link.hash.slice(1)), link.href);
  }
  for (const source of [html, read("_includes/header.html"), read("sitemap.xml")]) {
    assert.doesNotMatch(source, /technology[ -]horizons|forecast/i);
  }
});

test("all project sites and the research archive are reachable without JavaScript", (t) => {
  const { document } = home(t);
  const cards = document.querySelectorAll("#projects article");
  assert.equal(cards.length, 3);
  for (const card of cards) {
    assert.ok(card.querySelector("details:not([open]) > summary"));
    assert.ok(card.querySelector("details li"));
    assert.ok(card.querySelector("img[alt]").alt);
    assert.equal(card.querySelector("details a"), null);
  }
  const hosts = [...document.querySelectorAll("#projects a")].map((a) => a.hostname);
  assert.deepEqual(hosts, [
    "soundscript.net", "www.automationglance.com", "www.universeglance.com", "skyglance.org",
  ]);
  assert.ok(document.querySelector('#research a[href="/white-papers.html"]'));
  assert.equal(document.querySelector("[data-paper-source]").hidden, true);
});

test("the first four papers have matching DOI, access action and collapsed abstract", async (t) => {
  const list = await loadPapers(t, new Response(archive));
  const source = JSDOM.fragment(archive).querySelectorAll("#paper-list-zenodo > .paper-item");
  const papers = [...list.querySelectorAll("article")];
  assert.equal(papers.length, 4);
  papers.forEach((paper, i) => {
    const expected = source[i];
    for (const [from, to] of [[".paper-title", "h3 a"], [".paper-download", ".paper-download"]]) {
      const link = paper.querySelector(to);
      assert.equal(link.getAttribute("href"), new URL(expected.querySelector(from).getAttribute("href"), list.baseURI).href);
      assert.equal(link.closest("details"), null);
    }
    assert.equal(paper.querySelector("details").open, false);
    assert.equal(paper.querySelector("details p").textContent,
      expected.querySelector(".paper-description").textContent.trim().replace(/\s+/g, " "));
  });
});

test("a restricted Zenodo file never replaces a separately published site copy", async (t) => {
  const list = await loadPapers(t, new Response(archive), {access: {files: "restricted"}});
  const links = list.querySelectorAll(".paper-download");
  assert.equal(links.length, 5);
  assert.ok([...links].every(link => link.pathname.startsWith("/papers/")));
  assert.equal(list.querySelectorAll(".pdf-status:not([hidden])").length, 0);
});

test("a Zenodo-only highlight keeps the record and contact links when restricted", async (t) => {
  const doc = new JSDOM(archive).window.document;
  const item = doc.querySelector("#camel");
  item.dataset.zenodoAccess = "unknown";
  item.querySelector(".paper-meta strong").remove();
  item.querySelector(".paper-documents").remove();
  item.querySelector(".paper-actions").insertAdjacentHTML("afterbegin",
    '<a class="view-record" href="https://zenodo.org/records/25670383">View Zenodo Record</a>');
  item.querySelector(".paper-actions").insertAdjacentHTML("afterend",
    '<p class="access-notice"><a href="/contact.html">contact the author</a></p>');
  const list = await loadPapers(t, new Response(doc.documentElement.outerHTML), {access: {files: "restricted"}});
  const card = list.querySelector('h3 a[href$=".25670383"]').closest("article");
  assert.match(card.querySelector(".paper-meta").textContent, /Restricted PDF/);
  assert.equal(card.querySelector(".view-record").href, "https://zenodo.org/records/25670383");
  assert.equal(card.querySelector(".record-actions a + a").pathname, "/contact.html");
  assert.equal(card.querySelector(".paper-download, [href*='.pdf'], [href*='/files/']"), null);
});

test("an unsafe paper link is skipped without losing the fourth valid paper", async (t) => {
  const broken = '<li class="paper-item"><a class="paper-title" href="javascript:void(0)">Bad link</a><p class="paper-meta">2026</p></li>';
  const list = await loadPapers(t, new Response(archive.replace(/<ul[^>]*id="paper-list-zenodo"[^>]*>/, "$&" + broken)));
  assert.equal(list.querySelectorAll("article").length, 4);
  assert.doesNotMatch(list.textContent, /Bad link/);
});

test("a failed archive request leaves a working fallback link", async (t) => {
  const list = await loadPapers(t, new Response(null, { status: 503 }));
  assert.ok(list.querySelector('a[href="/white-papers.html"]'));
  assert.doesNotMatch(list.textContent, /Loading/);
});

test("the research summary uses the whole library and links straight to analytics", async (t) => {
  const list = await loadPapers(t, new Response(archive));
  const doc = list.ownerDocument;
  assert.equal(doc.querySelector(".research-counts").hidden, false);
  assert.deepEqual(
    [...doc.querySelectorAll(".research-counts strong")].map((el) => el.textContent),
    ["13", "10", "6"],
  );
  assert.equal(list.querySelectorAll(".paper").length, 4);
  const link = doc.querySelector("#research .analytics-link");
  assert.equal(link.getAttribute("href"), "/white-papers.html#research-analytics");
  assert.ok(JSDOM.fragment(archive).getElementById(link.hash.slice(1)));
});

test("adding a site-only paper updates counts without changing the archived highlights", async (t) => {
  const extra = '<li class="paper-item"><span class="topic">Robotics</span></li>';
  const updated = archive.replace('<ul id="paper-list-local">', '$&' + extra);
  const list = await loadPapers(t, new Response(updated));
  const doc = list.ownerDocument;
  assert.equal(doc.querySelector("#total-papers").textContent, "14");
  assert.equal(doc.querySelector("#total-archived").textContent, "10");
  assert.equal(doc.querySelector("#total-topics").textContent, "7");
  assert.equal(list.querySelectorAll(".paper").length, 4);
});

test("the analytics link remains available without counts if the archive is offline", async (t) => {
  const list = await loadPapers(t, new Response(null, { status: 503 }));
  const doc = list.ownerDocument;
  assert.equal(doc.querySelector(".research-counts").hidden, true);
  assert.equal(doc.querySelector(".analytics-link").closest("[hidden]"), null);
});

test("the homepage prefers the public Zenodo download after verification", async (t) => {
  const list = await loadPapers(t, new Response(archive), url => Response.json({
    metadata: {access_right: "open"},
    files: url.endsWith("/25747766") ? [{key: "MANTA_Concept_Paper_v1.1.pdf"}] : [{key: extensionPDF}, {key: conceptPDF}],
  }));
  const manta = list.querySelector("article");
  assert.equal(manta.querySelector(".paper-download").href,
    "https://zenodo.org/records/25747766/files/MANTA_Concept_Paper_v1.1.pdf?download=1");
  const camel = list.querySelector('h3 a[href$=".25670383"]').closest("article");
  assert.match(camel.querySelector(".paper-meta").textContent, /CC BY-NC-ND 4.0 · Open access/);
  assert.equal(camel.querySelector(".record-actions"), null);
  assert.deepEqual([...camel.querySelectorAll(".paper-download")].map(link => link.href),
    [conceptPDF, extensionPDF].map(key => "https://zenodo.org/records/25670383/files/" + key + "?download=1"));
  assert.match(camel.querySelector("details").textContent, /Distributed Reactive Mesh Power Chip/);
  assert.equal(list.querySelectorAll("a[download]").length, 5);
});

test("the homepage uses local downloads on failure and retries only the affected record", async (t) => {
  const ids = [];
  const list = await loadPapers(t, new Response(archive), url => {
    ids.push(url.split("/").pop());
    if (ids.length <= 3) return new Response(null, {status: 403});
    return Response.json({metadata: {access_right:"open"}, files: [{key: conceptPDF}, {key: extensionPDF}]});
  });
  const camel = list.querySelector('h3 a[href$=".25670383"]').closest("article");
  assert.equal(camel.querySelector(".paper-download").pathname, "/papers/CAMEL_Integrated_Concept_Paper.pdf");
  assert.deepEqual([...camel.querySelectorAll(".paper-download")].map(link => link.pathname),
    ["/papers/" + conceptPDF, "/papers/" + extensionPDF]);
  const button = camel.querySelector(".pdf-status button");
  button.click();
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(ids.slice(3), ["25670383"]);
  assert.ok([...camel.querySelectorAll(".paper-download")].every(link => link.hostname === "zenodo.org"));
  assert.ok(camel.querySelector(".pdf-status").hidden);
});
