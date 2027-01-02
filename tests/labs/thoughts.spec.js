import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

test.use({ locale: "en-US", timezoneId: "America/Los_Angeles" });

test("Sparks navigation, layout, permanent links, RSS and latest three agree", async ({ page, request }) => {
  await page.goto("/thoughts/");
  await expect(page).toHaveTitle("Sparks — Anup Dharangutti");
  await expect(page.getByRole("heading", { level: 1 })).toHaveAccessibleName("Sparks");
  await expect(page.locator('.site-nav [aria-current="page"]')).toHaveAccessibleName("Sparks");
  await expect(page.locator('.site-nav [aria-current="page"]')).toHaveAttribute("href", "/thoughts/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://www.dharangutti.in/thoughts/");
  await expect(page.locator('link[rel="alternate"]')).toHaveAttribute("href", "/thoughts/feed.xml");
  const ids = await page.locator(".timeline article").evaluateAll((entries) => entries.map((e) => e.id));
  expect(new Set(ids).size).toBe(ids.length);
  await expect(page.locator(".empty")).toHaveCount(ids.length ? 0 : 1);
  await expect(page.locator(".timeline script, .filters script")).toHaveCount(0);
  const dates = await page.locator(".timeline time").evaluateAll((times) => times.map((t) => Date.parse(t.dateTime)));
  expect(dates).toEqual([...dates].sort((a, b) => b - a));
  const links = ids.map((id) => "/thoughts/#" + id);
  const feed = await request.get("/thoughts/feed.xml");
  expect(feed.ok()).toBeTruthy();
  const { title, items } = await page.evaluate((xml) => {
    const doc = new DOMParser().parseFromString(xml, "application/xml");
    if (!doc.querySelector("rss channel")) throw new Error("Invalid RSS");
    return {
      title: doc.querySelector("channel > title").textContent,
      items: [...doc.querySelectorAll("item guid")].map((node) => node.textContent),
    };
  }, await feed.text());
  expect(title).toBe("Sparks — Anup Dharangutti");
  expect(items).toEqual(links.map((path) => "https://www.dharangutti.in" + path));
  expect((await request.get("/_data/thoughts.yml")).status()).toBe(404);
  expect(await (await request.get("/sitemap.xml")).text()).toContain("<loc>https://www.dharangutti.in/thoughts/</loc>");

  for (const width of [1280, 961, 768, 460, 390, 320]) {
    await page.setViewportSize({ width, height: 850 });
    const menu = page.locator(".site-shortcuts summary");
    await menu.press("Enter");
    await expect(page.locator(".shortcut-list")).toBeVisible();
    const bounds = await page.locator(".shortcut-list").boundingBox();
    expect(bounds.x).toBeGreaterThanOrEqual(0);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(width);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await menu.press("Escape");
    await expect(menu).toBeFocused();
  }
  const audit = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(audit.violations.map((v) => [v.id, v.nodes.map((n) => n.target)])).toEqual([]);

  await page.route("https://zenodo.org/**", (route) => route.abort());
  await page.goto("/");
  const previews = page.locator(".latest-thoughts .spark-card");
  expect(await previews.evaluateAll((nodes) => nodes.map((a) => a.getAttribute("href")))).toEqual(links.slice(0, 3));
  await expect(page.locator(".sparks")).toHaveCount(ids.length ? 1 : 0);
  if (ids.length) {
    await expect(page.locator(".sparks + #projects")).toHaveCount(1);
    const section = page.getByRole("region", { name: "Sparks" });
    const all = section.getByRole("link", { name: "All Sparks" });
    await expect(all).toHaveAttribute("href", "/thoughts/");
    const first = previews.first();
    await expect(first.locator("time")).toHaveAttribute("aria-label", /.+/);
    await expect(first.locator("h3")).toHaveText(/\S/);
    await expect(first.locator("p")).toHaveText(/\S/);
    const cardsAudit = await new AxeBuilder({ page }).include(".sparks").withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
    expect(cardsAudit.violations.map((v) => v.id)).toEqual([]);
    await all.focus();
    await page.keyboard.press("Tab");
    await expect(first).toBeFocused();
    await expect(first).toHaveCSS("outline-style", "solid");
    await first.hover();
    await expect(first).toHaveCSS("text-decoration-line", "none");
    await page.keyboard.press("Enter");
    await expect(page.locator("article:target")).toHaveAttribute("id", ids[0]);
  }
});

test("filters, local time and copy links are usable by keyboard", async ({ page }) => {
  // Exercise controls even when the repository contains only the sample draft.
  await page.goto("/thoughts/");
  await page.locator("main").evaluate((main) => {
    main.innerHTML = `
      <div class="filters" hidden>
        <button data-filter="" aria-pressed="true">All</button>
        <button data-filter="Life" aria-pressed="false">Life</button>
      </div>
      <div role="status"></div>
      <div class="timeline">
        ${["Life", "Science"].map((name, i) => `
          <article id="t${i}" data-category="${name}">
            <a class="permalink" href="#t${i}"><time class="thought-time" datetime="2026-08-15T00:03:00+05:30">15 Aug 2026 · 12:03 AM IST</time></a>
            <button class="copy" hidden><span>Copy link</span></button>
          </article>`).join("")}
      </div>`;
    Object.defineProperty(navigator, "clipboard", { value: { writeText: (url) => { window.copied = url; } } });
  });
  await page.addScriptTag({ url: "/assets/js/thoughts.js" });
  const all = page.getByRole("button", { name: "All", exact: true });
  const life = page.getByRole("button", { name: "Life" });
  await all.press("ArrowRight");
  await expect(life).toBeFocused();
  await life.press("Space");
  await expect(life).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("#t1")).toBeHidden();
  await expect(page.getByRole("status")).toHaveText("1 Spark shown");
  await page.keyboard.press("Tab");
  await expect(page.locator("#t0 .permalink")).toBeFocused();
  await expect(page.locator("#t0 time")).toContainText("Aug 14, 2026");
  await expect(page.locator("#t0 time")).toHaveAttribute("aria-label", /August 14, 2026/);
  await expect(page.locator("#t0 time")).toHaveAttribute("title", /15 Aug 2026.*IST/);
  await page.keyboard.press("Tab");
  const copy = page.locator("#t0 .copy");
  await expect(copy).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("status")).toHaveText("Link copied");
  expect(await page.evaluate(() => window.copied)).toBe(page.url() + "#t0");
  await page.evaluate(() => { location.hash = "t1"; });
  await expect(page.locator("article:target")).toBeVisible();
  await expect(all).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByRole("status")).toHaveText("2 Sparks shown");
});
