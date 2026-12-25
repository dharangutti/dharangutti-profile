import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { JSDOM } from "jsdom";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const html = read("index.html").replace(/^---[\s\S]*?---\n/, "");
const script = read("assets/js/home-papers.js");
const archive = read("white-papers.html");

function home(t) {
  const { window } = new JSDOM(html, {
    url: "https://www.dharangutti.in/",
    runScripts: "outside-only",
  });
  t.after(() => window.close());
  return window;
}

async function loadPapers(t, response) {
  const window = home(t);
  const list = window.document.querySelector("[data-paper-source]");
  const calls = [];
  window.fetch = async (url) => {
    calls.push(url);
    return response;
  };
  window.eval(script);
  assert.equal(list.hidden, false);
  assert.equal(list.getAttribute("aria-busy"), "true");
  await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(calls, ["/white-papers.html"]);
  assert.equal(list.getAttribute("aria-busy"), "false");
  return list;
}

test("navigation targets exist and public entry points omit Technology Horizons", (t) => {
  const { document } = home(t);
  for (const link of document.querySelectorAll('a[href^="#"]')) {
    assert.ok(document.getElementById(link.hash.slice(1)), link.href);
  }
  for (const source of [html, read("header.html"), read("sitemap.xml")]) {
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

test("the first four papers have matching DOI, PDF and collapsed abstract", async (t) => {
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
