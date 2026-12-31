import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";

const registry = JSON.parse(readFileSync(new URL("../../_data/labs.json", import.meta.url)));
const models = registry.studies.filter((s) => s.url);
const studies = models.filter((s) => s.availability === "Operational");

async function responsive(page, widths = [1280, 970, 768, 390, 320]) {
  for (const width of widths) {
    await page.setViewportSize({ width, height: 850 });
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    expect(overflow, "horizontal overflow at " + width).toBeLessThanOrEqual(1);
    const clipped = await page.locator("figure svg").evaluateAll((figures) => {
      const problems = [];
      for (const svg of figures) {
        const bounds = svg.getBoundingClientRect();
        const labels = [];
        for (const text of svg.querySelectorAll("text")) {
          const t = text.getBoundingClientRect();
          if (
            t.left < bounds.left - 1 ||
            t.right > bounds.right + 1 ||
            labels.some(
              (b) => b.left < t.right && b.right > t.left && b.top < t.bottom && b.bottom > t.top,
            )
          )
            problems.push(text.textContent);
          labels.push(t);
        }
      }
      return problems;
    });
    expect(clipped, "chart label clipping or overlap at " + width).toEqual([]);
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
    const explore = paper.getByRole("link", { name: "Explore Labs — " + s.name, exact: true });
    await expect(explore).toHaveText("Explore Labs →");
    await explore.click();
    await expect(page).toHaveURL("/labs/" + s.url);
    // The worker can reveal the entire workbench above the return link after load.
    await expect(page.locator("#feedback")).toHaveText("Baseline displayed.");
    await expect(page.getByRole("link", { name: "View on Zenodo" })).toHaveAttribute(
      "href",
      record,
    );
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
  await expect(page.locator('.site-nav a[href="/labs/"]')).toBeVisible();
  const labs = page.locator(".library-nav").getByRole("link", { name: "Labs", exact: true });
  await expect(labs).toHaveAttribute("href", "/labs/");
  await labs.click();
  await expect(page).toHaveURL("/labs/");
  await expect(page.locator(".entry")).toHaveCount(studies.length);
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
    if (study) {
      await expect(link).toHaveJSProperty("pathname", "/labs/" + study.url);
      await expect(link).toHaveText("Explore Labs →");
      await expect(link).toHaveAccessibleName("Explore Labs — " + study.name);
    } else await expect(link).toHaveCount(0);
  }
  await responsive(page);
  const dashboard = page.locator(".research-overview");
  const labs = dashboard.locator('a[href="/labs/"]');
  const comparisons = registry.comparisons.filter((c) => c.availability === "Operational");
  await expect(labs).toHaveAccessibleName(`Labs ${studies.length + comparisons.length} interactive experiments`);
  await expect(dashboard.locator(".analytics-link")).toBeVisible();
  await labs.press("Enter");
  await expect(page).toHaveURL("/labs/");
});

test("hypothesis matrix pairs each operational Lab with its own reference evidence", async ({ page }) => {
  await page.goto("/labs/");
  await page.getByRole("link", { name: "Validation matrix" }).press("Enter");
  await expect(page).toHaveURL(/#hypothesis-matrix$/);
  const table = page.getByRole("table", { name: "Hypothesis Validation Matrix" });
  await expect(table.getByRole("columnheader")).toHaveText([
    "Research", "Scientific Maturity", "Hypothesis Status", "Evidence",
  ]);
  await expect(table).toHaveAccessibleDescription(
    /Validation applies only to the tested hypotheses and stated assumptions, not to the complete proposed technologies\./,
  );
  const rows = table.locator("tbody tr");
  await expect(rows).toHaveCount(studies.length);
  for (const [index, lab] of studies.entries()) {
    const row = rows.nth(index);
    const research = row.getByRole("rowheader").getByRole("link");
    await expect(research).toHaveText(lab.name);
    await expect(research).toHaveJSProperty("pathname", "/labs/" + lab.url);
    const cells = row.getByRole("cell");
    await expect(cells).toHaveCount(3);
    await expect(cells.first()).toHaveText(lab.maturity + " · " + registry.maturity[lab.maturity]);
    const evidence = cells.last().getByRole("link");
    const experiments = [lab, ...registry.comparisons.filter(
      (s) => s.labId === lab.id && s.availability === "Operational",
    )];
    await expect(evidence).toHaveCount(experiments.length);
    for (const [i, study] of experiments.entries()) {
      const link = evidence.nth(i);
      await expect(link).toHaveText((i ? study.maturity + " · " : "") + study.matrix.evidence);
      await expect(link).toHaveAccessibleDescription(study.matrix.status);
      await expect(link).toHaveJSProperty("pathname", "/labs/" + study.url);
      await expect(link).toHaveJSProperty("hash", "#reference");
    }
  }

  // A wrapping finding must stay level with its status even on the narrowest screen.
  for (const width of [1280, 801, 768, 320]) {
    await page.setViewportSize({ width, height: 850 });
    const misplaced = await table.locator("td a").evaluateAll((links) =>
      links.filter((link) => {
        const status = document.getElementById(link.getAttribute("aria-describedby"));
        return Math.abs(status.getBoundingClientRect().top - link.getBoundingClientRect().top) > 1;
      }).map((link) => link.textContent),
    );
    expect(misplaced, "misaligned findings at " + width).toEqual([]);
  }
  // Enlarged text can leave too little space for even the two-column layout.
  await page.evaluate(() => (document.documentElement.style.fontSize = "200%"));
  for (const width of [801, 320]) {
    await page.setViewportSize({ width, height: 850 });
    const overflow = await table.evaluate((el) => el.scrollWidth - el.clientWidth);
    expect(overflow, "matrix overflow at 200% and " + width).toBeLessThanOrEqual(1);
  }
  const first = rows.first().locator("td a").first();
  const status = await rows.first().locator(".matrix-status strong").boundingBox();
  expect((await first.boundingBox()).y).toBeGreaterThanOrEqual(status.y + status.height - 1);
  await page.evaluate(() => document.documentElement.style.removeProperty("font-size"));
  await accessible(page);
  const udp = registry.comparisons.find((s) => s.id === "leo-download");
  await table.getByRole("link", { name: udp.matrix.evidence }).press("Enter");
  await expect(page.locator("#reference + p")).toHaveText(udp.protocol.reference);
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
  await expect(page.locator(".entry:visible")).toHaveCount(studies.length);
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
  await page.goto("/");
  await page.locator('.research-overview a[href="/labs/"]').click();
  await expect(page).toHaveURL("/labs/");
  await page.goto("/white-papers.html");
  await expect(page.locator(".open-lab")).toHaveCount(studies.length);
  await page.locator('.library-nav a[href="/labs/"]').click();
  await expect(page).toHaveURL("/labs/");
  await expect(page.locator(".entry")).toHaveCount(studies.length);
  await expect(page.locator("#hypothesis-matrix tbody tr")).toHaveCount(studies.length);
  await page.locator(".entry-action a").first().click();
  await expect(page.locator("#method")).toBeVisible();
  await expect(page.locator("#benchmarks article")).toHaveCount(studies[0].benchmarks.length);
  await expect(page.locator(".workbench")).toBeHidden();
  await expect(page.locator("#reference + p")).toHaveText(studies[0].protocol.reference);
  await page.locator("#protocol summary").press("Enter");
  await expect(page.locator("#protocol ol")).toBeVisible();
  await context.close();
});

async function download(page, id) {
  const [file] = await Promise.all([page.waitForEvent("download"), page.locator("#" + id).click()]);
  return readFileSync(await file.path(), "utf8");
}

// Exercise candidate models at their direct URLs before their catalogue links go live.
for (const study of [...models, ...registry.comparisons]) {
  test(
    study.id + " baseline, scientific results, comparison, exports and replay",
    async ({ page }, testInfo) => {
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto("/labs/" + study.url);
      await expect(page.getByText("Baseline displayed.")).toBeVisible();
      expect(JSON.parse(await page.locator("#study").textContent())).toEqual(study);
      await expect(page.locator(".evidence")).toContainText("No experimental validation");
      await expect(page.locator("#result-type")).toContainText(study.modelType);
      await expect(page.locator("#dataset")).toContainText(study.dataset.use);
      await expect(page.locator("#method")).toContainText(study.dataset.license);
      await expect(page.getByRole("link", { name: study.dataset.title })).toHaveAttribute(
        "href",
        study.dataset.url,
      );
      if (study.id === "ocean-energy") {
        await page.locator("#tables summary").press("Enter");
        await expect(page.locator("#tables details tbody tr")).toHaveCount(31);
        await expect(page.locator("#tables details tbody tr").last()).toContainText("Undefined");
        await responsive(page, [320, 1280]);
      }
      if (study.labId) {
        const parent = models.find((s) => s.id === study.labId);
        await expect(page.locator(".scope a")).toHaveAttribute("href", "../../" + parent.url);
        await expect(page.locator("#method")).toContainText(parent.doi);
        await expect(page.locator(".evidence")).toContainText("L3");
        await expect(page.locator("#residuals svg")).toHaveAccessibleName(
          /Predicted minus observed/,
        );
        await page.locator("#residuals summary").press("Enter");
        await page.locator("#method summary").press("Enter");
        await expect(page.locator("#method code")).toHaveCount(study.sources.length);
        if (study.id === "rvat-transfer")
          await expect(page.locator("#plot svg path")).toHaveCount(27);
      }
      await expect(page.locator("#aim")).toContainText(study.protocol.aim);
      await expect(page.locator("#reference + p")).toHaveText(study.protocol.reference);
      for (const id of ["laboratory", "protocol", "conclusion"])
        await page.locator("#" + id + " summary").press("Enter");
      await expect(page.locator("#protocol li")).toHaveCount(study.protocol.steps.length + 2);
      await expect(page.locator("#protocol dl")).toContainText(
        study.inputs.find((i) => i.key === study.protocol.vary[0]).label,
      );
      await expect(page.locator("#conclusion details")).toContainText(study.protocol.rule);
      const baseline = await page.locator("#run-conclusion").innerText();
      expect(baseline.length).toBeGreaterThan(20);
      await responsive(page, [320, 1280]);
      await expect(page.locator(".metrics dd")).toHaveCount(3);
      await page.locator("#plot summary").click();
      await expect(page.locator("#plot table")).toBeVisible();
      await accessible(page);
      await page.locator("#plot summary").click();
      const field = study.inputs[0];
      const input = page.locator("#param-" + field.key);
      const alternative = field.options ? Object.keys(field.options).at(-1) : field.min;
      if (field.options) await input.selectOption(alternative);
      else {
        await input.fill(String(field.max + 1));
        await page.getByText("Run experiment").click();
        expect(await input.evaluate((el) => el.validity.rangeOverflow)).toBeTruthy();
        await expect(page.locator("#feedback")).toContainText("still refer to Baseline");
        await expect(page.locator("#run-conclusion")).toHaveText(baseline);
        await input.fill(String(field.min));
      }
      await page.getByText("Run experiment").click();
      await expect(page.locator("#run-title")).toHaveText("Run 1");
      const config = await download(page, "config");
      expect(JSON.parse(config).inputs[field.key]).toBe(alternative);
      const report = JSON.parse(await download(page, "json"));
      expect(report.dataset).toEqual(study.dataset);
      if (study.labId) {
        expect(report.labId).toBe(study.labId);
        expect(report.experimentId).toBe(study.id);
        expect(report.sources).toEqual(study.sources);
        expect(report.doi).toBe(models.find((s) => s.id === study.labId).doi);
        await expect(page.locator("#residuals tbody tr")).toHaveCount(report.results.metrics.count);
      }
      expect(report.protocol).toBe("DSEP v1.0");
      expect(new Date(report.timestamp).toISOString()).toBe(report.timestamp);
      await expect(page.locator("#conclusion-run")).toHaveText("Run 1");
      await expect(page.locator("#run-conclusion")).toHaveText(report.runConclusion);
      const [archive] = await Promise.all([
        page.waitForEvent("download", { timeout: 15000 }),
        page.getByRole("button", { name: "Reproducibility package" }).press("Enter"),
      ]);
      expect(archive.suggestedFilename()).toContain(study.modelVersion + "-Run-1-reproduce.tar");
      const cwd = testInfo.outputPath("replay");
      mkdirSync(cwd, { recursive: true });
      execFileSync("tar", ["-xf", await archive.path()], { cwd });
      expect(JSON.parse(readFileSync(join(cwd, "config.json")))).toEqual(JSON.parse(config));
      expect(JSON.parse(readFileSync(join(cwd, "expected.json")))).toEqual(report.results);
      expect(JSON.parse(readFileSync(join(cwd, "record.json")))).toEqual(report);
      expect(
        execFileSync(process.execPath, ["core/replay.mjs"], { cwd, encoding: "utf8" }),
      ).toContain("replay passed");
      if (study.id === "camel") {
        writeFileSync(
          join(cwd, "record.json"),
          JSON.stringify({ ...report, runConclusion: "Unverified" }),
        );
        const altered = spawnSync(process.execPath, ["core/replay.mjs"], { cwd, encoding: "utf8" });
        expect(altered.status).toBe(1);
        expect(altered.stderr).toContain("record.runConclusion");
      }
      await expect(page.locator("#package-status")).toContainText("prepared for Run 1");
      expect(report.physicalValidation).toBe(false);
      const chart = report.results.chart;
      const graphic = page.locator("#plot svg");
      await expect(graphic).toHaveAccessibleName(new RegExp(chart.title));
      await expect(graphic.locator("polyline")).toHaveCount(chart.columns.length - 1);
      await expect(page.locator("#plot tbody tr")).toHaveCount(chart.rows.length);
      for (const line of await graphic.locator("polyline").all()) {
        expect(await line.getAttribute("points")).not.toMatch(/NaN|Infinity/);
      }
      const csv = await download(page, "csv");
      expect(csv).toContain(study.modelVersion);
      expect(csv).toContain(report.runConclusion);
      await page.getByText("Reset to baseline").click();
      await expect(input).toHaveValue(String(field.default));
      await page.locator("#file").setInputFiles({
        name: "run.json",
        mimeType: "application/json",
        buffer: Buffer.from(config),
      });
      await expect(page.locator("#run-title")).toHaveText("Run 2");
      expect(JSON.parse(await download(page, "json")).results).toEqual(report.results);
      await page.locator("#file").setInputFiles({
        name: "report.json",
        mimeType: "application/json",
        buffer: Buffer.from(
          JSON.stringify({ ...report, results: {}, runConclusion: "Unverified" }),
        ),
      });
      await expect(page.locator("#run-title")).toHaveText("Run 3");
      expect(JSON.parse(await download(page, "json")).results).toEqual(report.results);
      await expect(page.locator("#run-conclusion")).toHaveText(report.runConclusion);
      await expect(page.locator("#comparison thead th")).toHaveCount(5);
      await page.locator("#file").setInputFiles({
        name: "wrong.json",
        mimeType: "application/json",
        buffer: Buffer.from("{}"),
      });
      await expect(page.locator("#feedback")).toContainText("Incompatible");
      await expect(page.locator("#run-title")).toHaveText("Run 3");
      await page.locator("#select-run").selectOption("Baseline");
      await expect(page.locator("#run-conclusion")).toHaveText(baseline);
      await expect(input).toHaveValue(String(field.default));
      await page.locator("#select-run").selectOption("Run 1");
      await expect(input).toHaveValue(String(alternative));
      await responsive(page);
      await page.getByText("Clear runs").click();
      await expect(page.locator("#comparison thead th")).toHaveCount(2);
      expect(errors).toEqual([]);
    },
  );
}

test("stale package source fails closed and keeps the displayed result", async ({ page }) => {
  await page.goto("/labs/experiments/ocean-energy/");
  await expect(page.getByText("Baseline displayed.")).toBeVisible();
  await page.route("**/data/unh-rvat.js", (route) => route.fulfill({ body: "stale data" }));
  await page.getByRole("button", { name: "Reproducibility package" }).click();
  await expect(page.locator("#package-status")).toContainText("Source revision mismatch");
  await expect(page.locator("#package")).toBeEnabled();
  await expect(page.locator("#run-title")).toHaveText("Baseline");
});

test("Ocean Energy plots both exact switches and rejects a reversed window", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/labs/experiments/ocean-energy/");
  await expect(page.getByText("Baseline displayed.")).toBeVisible();
  await page.locator("#param-cutIn").fill("2.012");
  await page.locator("#param-cutOut").fill("2");
  await page.getByText("Run experiment").click();
  await expect(page.locator("#feedback")).toContainText("Cut-in speed");
  await expect(page.locator("#run-title")).toHaveText("Baseline");
  await page.locator("#param-cutOut").fill("2.022");
  await page.locator("#param-speed").fill("2.017");
  await page.getByText("Run experiment").click();
  await expect(page.locator("#run-title")).toBeFocused();
  const points = await page
    .locator("#plot polyline")
    .nth(1)
    .evaluate((line) => Array.from(line.points, (point) => [point.x, point.y]));
  const switches = points.filter(
    ([x, y], i) => i && x === points[i - 1][0] && y !== points[i - 1][1],
  );
  expect(switches).toHaveLength(2);
  const span = points.at(-1)[0] - points[0][0];
  expect((switches[1][0] - switches[0][0]) / span).toBeCloseTo(0.01 / 5, 5);
  await page.locator("#plot summary").press("Enter");
  await expect(page.locator("#plot table")).toBeVisible();
  await responsive(page, [320, 1280]);
  await expect(page.locator("#plot table")).toBeVisible();
});

test("independent comparisons share a Lab overview without changing the parent experiment", async ({
  page,
}) => {
  const comparisons = registry.comparisons.filter((s) => s.availability === "Operational");
  await page.goto("/labs/");
  await expect(page.locator(".entry")).toHaveCount(studies.length);
  const search = page.getByRole("searchbox");
  for (const c of comparisons) {
    await search.fill(c.title);
    await expect(page.locator(".entry:visible")).toHaveCount(1);
    await expect(
      page.locator(".entry:visible").getByRole("link", { name: c.title }),
    ).toHaveJSProperty("pathname", "/labs/" + c.url);
  }
  await page.goto("/labs/assessments/");
  for (const c of comparisons)
    await expect(page.locator("#" + c.labId + " a[href='../" + c.url + "']")).toHaveCount(1);
  for (const c of comparisons) {
    const parent = studies.find((p) => p.id === c.labId);
    await page.goto("/labs/" + parent.url);
    await expect(page.locator(".evidence")).toContainText(parent.maturity);
    await expect(page.locator(".experiments [aria-current]")).toContainText(parent.title);
    await expect(page.locator("#feedback")).toHaveText("Baseline displayed.");
    await page.locator(".experiments a[href='../../" + c.url + "']").click();
    await expect(page).toHaveURL("/labs/" + c.url);
    await expect(page.locator(".experiments [aria-current]")).toContainText(c.title);
    await expect(page.locator("#laboratory")).toContainText(parent.protocol.laboratory.background);
    await expect(page.locator("link[rel=canonical]")).toHaveAttribute(
      "href",
      "https://www.dharangutti.in/labs/" + c.url,
    );
    await expect(page.locator("#feedback")).toHaveText("Baseline displayed.");
    await page.locator(".scope a").click();
    await expect(page).toHaveURL("/labs/" + parent.url);
  }
});
