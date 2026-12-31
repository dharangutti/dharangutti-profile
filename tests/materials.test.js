import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import registry from "../_data/labs.json" with { type: "json" };
import { calculate, defaults } from "../labs/core/engine.js";
import { scan } from "../labs/core/adaptive-scan.js";
import { hardness } from "../labs/data/hardness.js";
import { spectra } from "../labs/data/carbon.js";
import * as thermal from "../labs/models/engineering-metals.js";
import * as overlap from "../labs/models/electromagnetic-interrogation.js";
import * as alloy from "../labs/models/alloy-hardness.js";
import * as sampling from "../labs/models/carbon-sampling.js";

const metal = registry.studies.find((s) => s.id === "engineering-metals");
const em = registry.studies.find((s) => s.id === "electromagnetic-interrogation");
const simulate = (changes) => calculate(metal, thermal, { ...defaults(metal), ...changes });
const measure = (changes) => calculate(em, overlap, { ...defaults(em), ...changes });

test("materials extracts match the independently audited XLSX columns", () => {
  const digest = (data) => createHash("sha256").update(JSON.stringify(data)).digest("hex");
  assert.equal(
    digest(hardness),
    "8b7e66860d60af472ba7336d53842171cc0a131b0c0baac88b0f14cdd67a566d",
  );
  assert.equal(digest(spectra), "5230f50d1c8e26b098ab20656090b09e4f5acc194894d31ba35e06974b535f66");
  assert.ok(spectra.oxalic.some(([, y]) => y < 0));
  assert.deepEqual(
    Object.values(spectra).map((s) => s.length),
    [203, 117],
  );
});

test("thermal survival distinguishes the rounded example, near-threshold cases and underflow", () => {
  assert.match(simulate({}).conclusion, /falls short/);
  assert.match(simulate({ barrier: 1.1627669 }).conclusion, /falls short/);
  assert.match(simulate({ barrier: 1.162767 }).conclusion, /meets/);
  assert.match(simulate({ barrier: 0.8 }).conclusion, /below numerical range/);
  for (const c of metal.benchmarks) {
    const { survival } = simulate(c.inputs).metrics;
    if (c.expected.survival) assert.ok(Math.abs(survival / c.expected.survival - 1) < 1e-11);
    else assert.equal(survival, 0);
  }
  assert.throws(() => simulate({ duration: 0.5 }), /integer/);
});

test("moving a pulse changes the path but preserves the hazard integral", () => {
  const settings = { duration: 500, hot: 370, barrier: 1.25 };
  const early = simulate({ ...settings, timing: "early" });
  const late = simulate({ ...settings, timing: "late" });
  assert.deepEqual(early.metrics, late.metrics);
  assert.notEqual(
    early.chart.rows.find(([t]) => t === 500)[1],
    late.chart.rows.find(([t]) => t === 500)[1],
  );
  for (const { chart, metrics } of [early, late]) {
    assert.equal(chart.rows.at(-1)[0], 1000);
    assert.equal(chart.rows.at(-1)[1], metrics.survival);
    for (const [i, [, s, control]] of chart.rows.entries()) {
      assert.ok(s >= 0 && s <= control + 1e-12);
      if (i) assert.ok(s <= chart.rows[i - 1][1]);
    }
  }
  const constant = simulate({ hot: 300, duration: 500 });
  assert.equal(constant.metrics.survival, constant.metrics.control);
});

test("hardness fits use only early readings and retain late overprediction", () => {
  for (const [temperature, series] of Object.entries(hardness)) {
    const fit = alloy.run({ temperature, method: "relax" });
    const flat = alloy.run({ temperature, method: "hold" });
    const means = series.map(([, ...v]) => v.reduce((a, b) => a + b) / 5);
    const [a, b, c] = means;
    const floor = (a * c - b * b) / (a - 2 * b + c);
    assert.equal(fit.metrics.count, temperature === "180" ? 4 : 6);
    for (const [i, [time, predicted, observed]] of fit.chart.rows.entries()) {
      assert.ok(time > 500);
      assert.equal(observed, means[i + 3]);
      assert.equal(flat.chart.rows[i][1], c);
      assert.ok(
        Math.abs(predicted - floor - (a - floor) * ((c - floor) / (a - floor)) ** (time / 500)) <
          1e-9,
      );
    }
    assert.match(fit.conclusion, /lower than/);
    assert.ok(fit.metrics.bias > 0 && fit.metrics.mae < flat.metrics.mae);
    if (temperature === "160") assert.ok(fit.residuals.rows.every(([, v]) => v > 0));
  }
});

test("adaptive selection never reads held-out values and preserves the original energy grid", () => {
  for (const [sample, series] of Object.entries(spectra)) {
    const energy = series.map(([x]) => x);
    for (const method of ["contrast", "width"]) {
      for (const budget of [4, 8, 16]) {
        const reads = [];
        const result = scan(
          energy,
          (i) => {
            assert.equal(i % 2, 0);
            reads.push(i);
            return series[i][1];
          },
          budget,
          method,
        );
        assert.equal(reads.length, result.initial + budget);
        assert.equal(new Set(reads).size, reads.length);
        const run = sampling.run({ sample, method, budget: String(budget) });
        assert.deepEqual(
          run.chart.rows.map(([x, , obs]) => [x, obs]),
          series.filter((_, i) => i % 2),
        );
        assert.deepEqual(
          result.predictions.map(([i, v]) => [energy[i], v]),
          run.chart.rows.map(([x, y]) => [x, y]),
        );
        assert.match(run.conclusion, method === "contrast" ? /lower MAE/ : /higher MAE/);
      }
    }
  }
  assert.throws(() => scan(Array(9).fill(1), () => 0, 1, "width"), /increasing/);
  assert.throws(
    () =>
      scan(
        Array.from({ length: 9 }, (_, i) => i),
        () => 0,
        4,
        "width",
      ),
    /budget/,
  );
});

test("gain correction, energy offsets and assumed uncertainty have distinct effects", () => {
  for (const gain of [-20, 0, 20]) {
    const ideal = measure({ gain, shift: 0 });
    assert.equal(ideal.metrics.peak, 0);
    assert.ok(ideal.metrics.mae > 0);
    assert.match(ideal.conclusion, /No sampled pair/);
    const uncorrected = measure({ gain, shift: 0, correction: "nominal" });
    assert.equal(uncorrected.metrics.flagged > 0, gain !== 0);
  }
  const baseline = measure({});
  assert.equal(baseline.metrics.flagged, 4);
  assert.match(baseline.conclusion, /4 of 25/);
  const wider = measure({ sigma: 0.02 });
  assert.equal(wider.metrics.mae, baseline.metrics.mae);
  assert.equal(wider.metrics.peak * 2, baseline.metrics.peak);
  for (const [, a, b, z, counts] of baseline.tables[1].rows) {
    assert.ok(Math.abs((counts - 20) / 10500 - b) < 1e-14);
    assert.ok(Math.abs(z - Math.abs(a - b) / Math.sqrt(0.0002)) < 1e-12);
  }
  assert.throws(() => measure({ sigma: 0 }), /must be/);
  assert.throws(() => measure({ budget: 2.5 }), /integer/);
});
