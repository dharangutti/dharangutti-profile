import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";

const registry = JSON.parse(readFileSync(new URL("../../_data/labs.json", import.meta.url)));
const studies = registry.studies.filter((s) => s.url && s.availability === "Operational");

async function responsive(page, widths = [1280, 970, 768, 390, 320]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 850 });
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, "horizontal overflow at " + width).toBeLessThanOrEqual(1);
  }
}

async function accessible(page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(
    results.violations.map((v) => [v.id, v.nodes.map((n) => [n.target, n.failureSummary])]),
  ).toEqual([]);
}

test("built registry and paper navigation preserve version and analytics", async ({
  page,
  request,
}) => {
  const built = await request.get("/labs/registry.json");
  expect(await built.json()).toEqual(registry);
  await page.route("https://zenodo.org/**", (route) => route.abort());
  await page.goto("/white-papers.html");
  await expect(page.locator(".open-lab")).toHaveCount(studies.length);
  await expect(page.locator(".paper-stats[data-zenodo-record]")).toHaveCount(10);
  for (const s of studies) {
    const paper = page.locator("#" + s.id);
    const record = await paper.locator(".zenodo-record").getAttribute("href");
    await paper.getByRole("link", { name: "Explore in Dharangutti Labs" }).click();
    await expect(page).toHaveURL("/labs/" + s.url);
    await expect(page.getByRole("link", { name: "View on Zenodo" })).toHaveAttribute("href", record);
    const read = page.getByRole("link", { name: "Read Research Paper" });
    await expect(read).toHaveAttribute("href", s.documents[0]);
    for (const file of s.documents) {
      await expect(page.locator(`main a[href="${file}"]`)).toHaveCount(1);
      const pdf = await request.get(file);
      expect((await pdf.body()).subarray(0, 5).toString()).toBe("%PDF-");
    }
    await page.locator('#method a[href^="/white-papers.html#"]').click();
    await expect(page).toHaveURL("/white-papers.html#" + s.id);
    await expect(paper).toBeVisible();
  }
  await responsive(page);
  await page.locator('.library-nav a[href="#research-analytics"]').click();
  await expect(page.locator("#research-analytics")).toBeVisible();
  await page.locator('.site-nav a[href="/labs/"]').click();
  await expect(page.locator(".entry")).toHaveCount(5);
});

test("featured papers inherit only their own operational Lab links", async ({ page }) => {
  await page.route("https://zenodo.org/**", (route) => route.abort());
  await page.goto("/");
  const cards = page.locator("#home-paper-list .paper");
  await expect(cards).toHaveCount(4);
  for (const card of await cards.all()) {
    const record = await card.locator("h3 a").getAttribute("href");
    const study = studies.find((s) => record === "https://doi.org/" + s.doi);
    const link = card.locator(".open-lab");
    if (study) await expect(link).toHaveJSProperty("pathname", "/labs/" + study.url);
    else await expect(link).toHaveCount(0);
  }
  await responsive(page);
});

test("search, filter, clear, assessment routes and keyboard", async ({ page }) => {
  await page.goto("/labs/");
  await page.keyboard.press("Tab");
  await expect(page.locator(".skip")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  await accessible(page);
  await responsive(page);
  const search = page.getByRole("searchbox");
  await search.fill("10.5281/zenodo.24356293");
  await expect(page.locator(".entry:visible")).toHaveCount(1);
  await page.getByRole("combobox").selectOption("Mobile engineering");
  await expect(page.getByRole("status")).toContainText("No matching");
  await search.fill("");
  await expect(page.locator(".candidate:visible")).toHaveCount(2);
  await page.getByText("Clear filters").click();
  await expect(page.locator(".entry:visible")).toHaveCount(5);
  await page.getByText("Review all publication assessments").click();
  await expect(page.locator("main section")).toHaveCount(13);
  await accessible(page);
  await responsive(page, [320, 1024]);
  await page.locator("footer").getByText("Methodology").click();
  await expect(page.locator(".levels dt")).toHaveCount(6);
  await accessible(page);
  await responsive(page, [1024, 320]);
});

test("static reading and links survive without scripting", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
  const page = await context.newPage();
  await page.goto("/labs/");
  await expect(page.locator(".entry")).toHaveCount(5);
  await page.locator(".entry-action a").first().click();
  await expect(page.locator("#method")).toBeVisible();
  await expect(page.locator("#benchmarks article")).toHaveCount(3);
  await expect(page.locator(".workbench")).toBeHidden();
  await context.close();
});

async function download(page, id) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#" + id).click()]);
  return readFileSync(await file.path(), "utf8");
}

for (const study of studies) {
  test(
    study.id + " baseline, scientific results, comparison, exports and replay",
    async ({ page }) => {
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("/labs/" + study.url);
      await expect(page.getByText("Baseline displayed.")).toBeVisible();
      expect(JSON.parse(await page.locator("#study").textContent())).toEqual(study);
      await expect(page.locator(".metrics dd")).toHaveCount(3);
      await page.locator("#plot summary").click();
      await expect(page.locator("#plot table")).toBeVisible();
      await accessible(page);
      await page.locator("#plot summary").click();
      const field = study.inputs[0];
      const input = page.locator("#param-" + field.key);
      await input.fill(String(field.max + 1));
      await page.getByText("Run experiment").click();
      expect(await input.evaluate((el) => el.validity.rangeOverflow)).toBeTruthy();
      await input.fill(String(field.min));
      await page.getByText("Run experiment").click();
      await expect(page.locator("#run-title")).toHaveText("Run 1");
      const config = await download(page, "config");
      expect(JSON.parse(config).inputs[field.key]).toBe(field.min);
      const report = JSON.parse(await download(page, "json"));
      expect(report.physicalValidation).toBe(false);
      expect(await download(page, "csv")).toContain(study.modelVersion);
      await page.getByText("Reset to baseline").click();
      await expect(input).toHaveValue(String(field.default));
      await page
        .locator("#file")
        .setInputFiles({
          name: "run.json",
          mimeType: "application/json",
          buffer: Buffer.from(config),
        });
      await expect(page.locator("#run-title")).toHaveText("Run 2");
      expect(JSON.parse(await download(page, "json")).results).toEqual(report.results);
      await expect(page.locator("#comparison thead th")).toHaveCount(4);
      await page
        .locator("#file")
        .setInputFiles({
          name: "wrong.json",
          mimeType: "application/json",
          buffer: Buffer.from("{}"),
        });
      await expect(page.locator("#feedback")).toContainText("Incompatible");
      await expect(page.locator("#run-title")).toHaveText("Run 2");
      await page.locator("#select-run").selectOption("Baseline");
      await expect(input).toHaveValue(String(field.default));
      await page.locator("#select-run").selectOption("Run 1");
      await expect(input).toHaveValue(String(field.min));
      await responsive(page);
      await page.getByText("Clear runs").click();
      await expect(page.locator("#comparison thead th")).toHaveCount(2);
      expect(errors).toEqual([]);
    },
  );
}
