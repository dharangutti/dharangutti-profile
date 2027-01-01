import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { JSDOM } from "jsdom";

const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, root), "utf8");
const header = read("_includes/header.html");
const script = read("assets/js/site-header.js");

test("every page template includes the shared navigation and its styles", () => {
  const pages = readdirSync(root).filter((name) => name.endsWith(".html"));
  for (const file of [...pages, "_layouts/notebook.html", "_layouts/labs.html"]) {
    const page = read(file);
    if (!file.startsWith("_layouts/")) {
      assert.match(page, /^---\r?\n/, file);
    }
    assert.equal(page.match(/{% include header\.html/g)?.length, 1, file);
    assert.match(page, /href="\/styles\.css"/, file);
    assert.doesNotMatch(page, /include-header\.js|breadcrumb\.js/, file);
  }
});

test("section and important links resolve from a nested article without JavaScript", (t) => {
  const { window } = new JSDOM(header, {
    url: "https://www.dharangutti.in/notebook/2026-01-03.html",
  });
  t.after(() => window.close());
  const nav = window.document.querySelector(".site-nav");
  assert.equal(nav.querySelector(".site-brand").pathname, "/");
  assert.equal(nav.querySelector(".site-contact").pathname, "/contact.html");
  assert.deepEqual(
    [...nav.querySelectorAll(".site-sections > a")].map((a) => a.pathname + a.hash),
    ["/#projects", "/#writing", "/thoughts/", "/#research", "/labs/"],
  );
  assert.deepEqual(
    [...nav.querySelectorAll(".shortcut-list a")].map((a) => a.pathname + a.hash),
    ["/white-papers.html", "/white-papers.html#research-analytics",
      "/engineering-notebook.html", "/automation-tips.html", "/celestial-calendar.html", "/cv.html"],
  );
  for (const a of nav.querySelectorAll("a")) {
    const doc = JSDOM.fragment(read(a.pathname.slice(1) + (a.pathname.endsWith("/") ? "index.html" : "")));
    if (a.hash) assert.ok(doc.getElementById(a.hash.slice(1)), a.href);
  }
});

test("important links track the active tab and close on Escape, focus exit or selection", (t) => {
  const { window } = new JSDOM(header, {
    url: "https://www.dharangutti.in/white-papers.html#research-analytics",
    runScripts: "outside-only",
  });
  t.after(() => window.close());
  window.eval(script);
  const doc = window.document;
  const menu = doc.querySelector(".site-shortcuts");
  const summary = menu.querySelector("summary");
  const active = () => menu.querySelector("[aria-current]");
  assert.equal(active().hash, "#research-analytics");
  window.history.replaceState(null, "", "#aurora-leo");
  window.dispatchEvent(new window.HashChangeEvent("hashchange"));
  assert.equal(active().getAttribute("href"), "/white-papers.html");
  summary.click();
  active().focus();
  assert.ok(menu.open);
  doc.dispatchEvent(new window.KeyboardEvent("keydown", { key: "Escape" }));
  assert.equal(menu.open, false);
  assert.equal(doc.activeElement, summary);
  summary.click();
  doc.querySelector(".site-contact").focus();
  assert.equal(menu.open, false);
  summary.click();
  active().addEventListener("click", (e) => e.preventDefault());
  active().click();
  assert.equal(menu.open, false);
});
