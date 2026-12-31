import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import test from "node:test";
import registry from "../_data/labs.json" with { type: "json" };
import { calculate, defaults, verify } from "../labs/core/engine.js";
import { compare } from "../labs/core/comparison.js";
import { configuration, report, parseConfig, csv } from "../labs/core/files.js";
import { sourcePaths, sourceDigest } from "../labs/core/package.js";
import { observations } from "../labs/data/unh-rvat.js";
import { tests as rotor } from "../labs/data/rvat-transfer.js";
import { curves } from "../labs/data/sofc.js";
import { road } from "../labs/data/road.js";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-12, a + " vs " + b);
const studies = registry.comparisons.map((s) => {
  const { name, doi, publication, paperVersion, manuscriptVersion } = registry.studies.find(
    (p) => p.id === s.labId,
  );
  return {
    ...s,
    name,
    doi,
    publication,
    paperVersion,
    manuscriptVersion: manuscriptVersion ?? null,
  };
});
const models = {};
for (const s of studies) models[s.id] = await import("../labs/models/" + s.id + ".js");
function run(id, input = {}) {
  const s = studies.find((s) => s.id === id);
  return calculate(s, models[id], { ...defaults(s), ...input });
}
test("comparison routes are distinct, source attribution is complete and parent levels stay fixed", () => {
  const all = [...registry.studies.filter((s) => s.url), ...studies];
  assert.equal(new Set(all.map((s) => s.id)).size, 14);
  assert.equal(new Set(all.map((s) => s.url)).size, 14);
  assert.deepEqual(
    studies.map((s) => s.labId),
    [
      "ocean-energy",
      "aurora-leo",
      "aurora-leo",
      "aurora-leo",
      "camel",
      "engineering-metals",
      "electromagnetic-interrogation",
    ],
  );
  for (const s of studies) {
    assert.equal(s.maturity, "L3");
    const p = registry.studies.find((p) => p.id === s.labId);
    assert.equal(p.maturity, p.id === "camel" ? "L1" : "L2");
    const newParent = ["engineering-metals", "electromagnetic-interrogation"].includes(p.id);
    assert.equal(p.modelVersion, newParent ? "1.0.0" : "1.2.0");
    const route = read("labs/" + s.url + "index.html");
    assert.ok(route.includes("study: " + p.id) && route.includes("comparison: " + s.id));
    assert.ok(read("sitemap.xml").includes("/labs/" + s.url + "<"));
    for (const k of [
      "title",
      "use",
      "license",
      "licenseUrl",
      "conditions",
      "limits",
      "version",
      "transformation",
      "url",
    ])
      assert.ok(s.dataset[k], k);
    assert.ok(
      s.sources.length &&
        s.sources.every((f) => f.url.startsWith("https://") && /^[a-f0-9]{64}$/.test(f.sha256)),
    );
    for (const k of [
      "aim",
      "basis",
      "apparatus",
      "rule",
      "reference",
      "analysis",
      "control",
      "steps",
    ])
      assert.ok(s.protocol[k].length);
    if (s.availability === "Operational") {
      assert.equal(s.validation, "Benchmark verified");
      assert.equal(s.verification.version, s.modelVersion);
      for (const k of [
        "scientific",
        "reproducibility",
        "accessibility",
        "responsive",
        "regression",
        "documentation",
      ])
        assert.equal(s.verification[k], "passed");
      assert.deepEqual(s.verification.browsers, ["chromium", "firefox", "webkit"]);
    }
  }
});
test("the licensed extracts match audited snapshots including zero and missing values", () => {
  for (const [source, hash] of [
    [rotor, "c0bb2c26823ae6855f193f7477809428c80a433f75db62d09d4eae34316bd1cd"],
    [road, "cef9a05a408f75d8cfdaa1735ed7d5ccc0994db74baea68190873b89780e0b83"],
    [curves, "844c3ed0b877031e09a6d3c66a0039d9c5c814f240ca90203769971b566f6105"],
  ])
    assert.equal(createHash("sha256").update(JSON.stringify(source)).digest("hex"), hash);
});
test("paired errors preserve signs, zero observations and absent uncertainty", () => {
  const p = [
    { x: 1, prediction: 3, observation: 0, uncertainty: 0 },
    { x: 2, prediction: -5, observation: -1 },
  ];
  const a = compare(p, "test", "test", "W");
  assert.deepEqual(a.metrics, { count: 2, bias: -0.5, mae: 3.5, rmse: Math.sqrt(12.5) });
  assert.deepEqual(a.chart.uncertainty, [0, null]);
  for (const invalid of [
    [],
    p.slice(0, 1),
    [p[1], p[0]],
    [p[0], p[0]],
    [p[0], { ...p[1], observation: NaN }],
    [p[0], { ...p[1], uncertainty: -1 }],
  ])
    assert.throws(() => compare(invalid));
});
for (const s of studies)
  test(
    s.id + " verifies independent targets, units, every option, export identity and replay",
    async () => {
      verify(s, models[s.id]);
      const files = Object.fromEntries(sourcePaths(s).map((p) => [p, read("labs/" + p)]));
      assert.equal(await sourceDigest(files), s.sourceSha256);
      const p = registry.studies.find((x) => x.id === s.labId);
      assert.throws(
        () => parseConfig(s, JSON.stringify(configuration(p, defaults(p)))),
        /experimentId/,
      );
      const bad = structuredClone(s);
      bad.benchmarks[0].expected.bias += 1;
      assert.throws(() => verify(bad, models[s.id]), /Benchmark failed/);
      let combos = [{}];
      for (const field of s.inputs) {
        const values = field.options ? Object.keys(field.options) : [3, 4, 5, 6];
        for (const value of field.options ? ["unknown", null] : [2, 7, 3.5, Infinity])
          assert.throws(() => run(s.id, { [field.key]: value }));
        combos = combos.flatMap((r) => values.map((v) => ({ ...r, [field.key]: v })));
      }
      for (const inputs of combos) {
        const result = run(s.id, inputs);
        const errors = result.chart.rows.map(([x, a, b], i) => {
          assert.deepEqual(result.residuals.rows[i], [x, a - b]);
          return a - b;
        });
        const n = errors.length;
        assert.equal(result.metrics.count, n);
        near(result.metrics.bias, errors.reduce((a, b) => a + b, 0) / n);
        near(result.metrics.mae, errors.reduce((a, b) => a + Math.abs(b), 0) / n);
        near(result.metrics.rmse, Math.hypot(...errors) / Math.sqrt(n));
        assert.equal(result.residuals.unit, s.outputs[0].unit);
        const record = report(s, { inputs, result });
        assert.equal(record.runConclusion, result.conclusion);
        assert.equal(record.labId, p.id);
        assert.equal(record.physicalValidation, false);
        assert.deepEqual(run(s.id, parseConfig(s, JSON.stringify(record))), result);
        assert.ok(csv(s, { inputs, result }).includes(s.sources[0].sha256));
      }
    },
  );
test("rotor holds out both speed series with no fitting or deletion", () => {
  for (const speed of ["0.8", "1.2"]) {
    const a = run("rvat-transfer", { speed });
    assert.equal(a.metrics.count, 31);
    assert.equal(a.chart.uncertainty.filter((u) => u === null).length, 4);
    for (const [i, [x, p, y]] of a.chart.rows.entries()) {
      const id = 30 - i;
      assert.equal(x, (i + 1) / 10);
      assert.equal(p, observations[id][3]);
      assert.equal(y, rotor[speed][id][3]);
      near(a.tables[2].rows[i][2], 500 * Number(speed) ** 3 * y);
    }
    assert.ok(a.chart.rows.at(-1)[2] < 0);
    assert.ok(a.metrics.mae < run("rvat-transfer", { speed, predictor: "constant" }).metrics.mae);
  }
  assert.throws(() => run("rvat-transfer", { speed: "1.0" }));
});
test("path predictions use only earlier dates and never treat absent windows as zeros", () => {
  for (const [key, data] of Object.entries(road)) {
    assert.equal(
      data.reduce((s, row) => s + row[1], 0),
      key === "download" ? 11754 : 1190,
    );
    const series = data.map(([, n, sum]) => sum / n);
    const prev = run("leo-" + key, { method: "previous" });
    for (const [i, [, p, y]] of prev.chart.rows.entries()) {
      near(p, series[i + 3]);
      near(y, series[i + 4]);
    }
    assert.equal(prev.metrics.mae < run("leo-" + key).metrics.mae, key !== "rtt");
  }
  assert.equal(Math.max(...road.loss.map((d) => d[4])), 98);
  assert.equal(run("leo-loss").residuals.unit, "percentage points");
});
test("SOFC scores odd tenths exclusively against the selected temperature sweep", () => {
  for (const [temperature, data] of Object.entries(curves)) {
    const a = run("sofc-voltage", { temperature });
    assert.equal(a.chart.rows.length, 11);
    for (const [i, [x, p, y]] of a.chart.rows.entries()) {
      assert.equal(x, (2 * i + 1) / 10);
      assert.equal(y, data[2 * i + 1][1]);
      near(p, (data[2 * i][1] + data[2 * i + 2][1]) / 2);
    }
    assert.ok(a.metrics.mae < run("sofc-voltage", { temperature, method: "chord" }).metrics.mae);
  }
});
