import { createHash } from "node:crypto";
import { observations } from "../labs/data/unh-rvat.js";
import { buildPackage, sourceDigest, sourcePaths } from "../labs/core/package.js";
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync, readdirSync } from "node:fs";
import { JSDOM } from "jsdom";
import registry from "../_data/labs.json" with { type: "json" };
import { calculate, defaults, validate, verify } from "../labs/core/engine.js";
import { configuration, csv, parseConfig, report } from "../labs/core/files.js";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const labs = registry.studies.filter((s) => s.url);
const models = new Map();
for (const s of labs) models.set(s.id, await import("../labs/models/" + s.id + ".js"));

test("registry covers every library record, release DOI, edition and local PDF", () => {
  const doc = JSDOM.fragment(read("white-papers.html"));
  const articles = JSON.parse(doc.querySelector('script[type="application/ld+json"]').textContent)[
    "@graph"
  ];
  assert.deepEqual(
    registry.studies.map((s) => s.id).sort(),
    [...doc.querySelectorAll(".paper-item")].map((n) => n.id).sort(),
  );
  assert.deepEqual(
    registry.studies.flatMap((s) => s.documents.map((p) => decodeURIComponent(p.slice(8)))).sort(),
    readdirSync(new URL("../papers/", import.meta.url))
      .filter((p) => p.endsWith(".pdf"))
      .sort(),
  );
  assert.equal(new Set(labs.map((s) => s.url)).size, labs.length);
  assert.equal(labs.length, 7);
  for (const s of registry.studies) {
    const item = doc.getElementById(s.id);
    assert.equal(item.querySelector(".paper-title").textContent, s.publication);
    assert.equal(
      item.querySelector(".doi-badge")?.href || null,
      s.doi && "https://doi.org/" + s.doi,
    );
    if (s.doi) {
      const article = articles.find((a) => a.identifier.endsWith("/" + s.doi));
      assert.equal(s.paperVersion, article.version);
      assert.equal(article.sameAs, item.querySelector(".zenodo-record").href);
      assert.equal(article.sameAs, "https://zenodo.org/records/" + s.doi.split(".").at(-1));
    }
    assert.deepEqual(
      [...item.querySelectorAll(".read")].map((a) => a.getAttribute("href")),
      s.id === "flux-logic" ? s.documents.slice(0, 1) : s.documents,
    );
    assert.ok(registry.disciplines.includes(s.discipline));
    assert.ok(
      s.assessment &&
        s.feasibility.length &&
        s.feasibility.every((t) => registry.assessmentTypes.includes(t)),
    );
    assert.ok(registry.maturity[s.maturity] && s.availability && s.validation);
    const tag = '{% include lab-link.html id="' + s.id + '" %}';
    assert.equal(item.textContent.includes(tag), Boolean(s.url && s.availability === "Operational"));
    if (s.url) assert.ok(read("labs/" + s.url + "index.html").includes("study: " + s.id));
    if (s.availability === "Operational") {
      assert.ok(s.url);
      assert.equal(s.validation, "Benchmark verified");
      assert.equal(s.verification.version, s.modelVersion);
      assert.match(s.verification.date, /^\d{4}-\d{2}-\d{2}$/);
      assert.deepEqual(s.verification.browsers, ["chromium", "firefox", "webkit"]);
      for (const gate of [
        "scientific",
        "reproducibility",
        "accessibility",
        "responsive",
        "regression",
        "documentation",
      ])
        assert.equal(s.verification[gate], "passed", s.id + " " + gate);
    }
  }
});

for (const s of labs) {
  const model = models.get(s.id);
  const input = defaults(s);
  const run = (values) => calculate(s, model, values);
  test(s.id + " versioned references cover all reported metrics and fail closed", () => {
    assert.equal(s.modelVersion, model.version);
    assert.match(model.version, /^\d+\.\d+\.\d+$/);
    for (const field of [
      "question",
      "hypothesis",
      "assumptions",
      "references",
      "equations",
      "limitations",
      "procedure",
      "uncertainty",
    ])
      assert.ok(s[field].length);
    assert.equal(s.tolerance.absolute, 1e-9);
    assert.equal(s.tolerance.relative, 1e-10);
    assert.ok(
      s.benchmarks.every((b) => b.source && b.derivation && Object.keys(b.expected).length),
    );
    assert.deepEqual(
      new Set(s.benchmarks.flatMap((b) => Object.keys(b.expected))),
      new Set(s.outputs.map((o) => o.key)),
    );
    verify(s, model);
    const invalid = structuredClone(s);
    invalid.benchmarks[0].expected[s.outputs[0].key] = -999;
    assert.throws(() => verify(invalid, model), /Benchmark failed/);
    invalid.benchmarks[0].expected = {};
    assert.throws(() => verify(invalid, model), /Empty benchmark/);
    assert.throws(() => calculate(s, { ...model, version: "other" }, input), /version/);
  });
  test(s.id + " boundaries, input domains and exact deterministic replay", () => {
    assert.deepEqual(run(input), run({ ...input }));
    assert.throws(() => run({}), /parameters/);
    assert.throws(() => run({ ...input, unknown: 1 }), /parameters/);
    for (const field of s.inputs) {
      const set = (value) => ({ ...input, [field.key]: value });
      const rejected = field.options
        ? ["invalid", "constructor", null]
        : [null, "", false, NaN, Infinity, -Infinity, "1", field.max + 0.01, field.min - 0.01];
      for (const v of rejected) assert.throws(() => run(set(v)), Error);
      for (const v of field.options ? Object.keys(field.options) : [field.min, field.max]) {
        validate(s, set(v));
        if (s.id === "ocean-energy" && set(v).cutIn >= set(v).cutOut)
          assert.throws(() => run(set(v)), /Cut-in/);
        else assert.deepEqual(run(set(v)), run(set(v)));
      }
    }
  });
  test(s.id + " full-precision JSON replay and CSV tables with units", () => {
    const record = { inputs: input, result: run(input) };
    const json = report(s, record);
    assert.equal(json.hypothesis, s.hypothesis);
    assert.equal(json.maturity, ["camel", "manta"].includes(s.id) ? "L1" : "L2");
    assert.equal(json.physicalValidation, false);
    assert.deepEqual(JSON.parse(JSON.stringify(json)).results, record.result);
    json.results.metrics = {}; // Imported files cannot substitute results for computation.
    for (const exportFile of [configuration(s, input), json])
      assert.deepEqual(run(parseConfig(s, JSON.stringify(exportFile))), run(input));
    for (const key of [
      "format",
      "experimentId",
      "modelVersion",
      "paperVersion",
      "doi",
      "units",
      "inputs",
    ])
      assert.throws(() => parseConfig(s, JSON.stringify({ ...json, [key]: null })));
    assert.throws(() => parseConfig(s, "bad JSON"));
    const units = { ...json.units, extraneous: "W" };
    assert.throws(() => parseConfig(s, JSON.stringify({ ...json, units })), /units/);
    assert.throws(
      () => parseConfig(s, JSON.stringify({ ...json, modelVersion: "0.0.0" })),
      /modelVersion/,
    );
    const content = csv(s, { inputs: input, result: run(input) });
    assert.ok(content.includes(s.modelVersion) && content.includes(s.doi));
    assert.ok(content.includes('"Physically validated","false"'));
    const rows = content.trim().split("\r\n");
    for (const row of rows) assert.match(row, /^"(?:[^"]|"")*"(?:,"(?:[^"]|"")*"){9}$/);
    for (const o of s.outputs)
      assert.ok(
        content.includes('"' + o.label + '","' + run(input).metrics[o.key] + '","' + o.unit + '"'),
      );
    assert.ok(rows.length > record.result.chart.rows.length);
  });
}

function evaluate(id, overrides = {}) {
  const s = labs.find((s) => s.id === id);
  return calculate(s, models.get(id), { ...defaults(s), ...overrides });
}
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) <= 1e-9, actual + " vs " + expected);
}

test("matrix findings distinguish model support from favourable outcomes", () => {
  const labels = new Set([
    "Supported within model",
    "Partially supported",
    "Empirically supported (component only)",
    "Inconclusive",
    "Not supported",
  ]);
  for (const s of [...registry.studies, ...registry.comparisons]) {
    if (s.availability !== "Operational") {
      assert.equal(s.matrix, undefined);
      continue;
    }
    assert.ok(s.url && s.hypothesis && s.protocol.reference && s.benchmarks.length, s.id);
    assert.ok(labels.has(s.matrix.status) && s.matrix.evidence.trim(), s.id);
    if (!s.labId) assert.notEqual(s.matrix.status, "Empirically supported (component only)");
  }

  // The reference hypothesis predicts a deficit. A higher recovery case reverses it.
  const vessel = labs.find((s) => s.id === "manta");
  const [reference, higher] = vessel.benchmarks.map((b) => b.expected);
  assert.ok(reference.margin < 0 && higher.margin > 0);
  assert.equal(vessel.matrix.status, "Supported within model");
  assert.match(vessel.matrix.evidence, /fall short of added energy costs/i);
  const rotor = labs.find((s) => s.id === "ocean-energy");
  assert.ok(rotor.benchmarks[1].expected.net < 0);
  assert.match(rotor.matrix.evidence, /overpredicts/i);
});

test("matrix component verdicts follow the matched reference comparisons", () => {
  const components = Object.fromEntries(registry.comparisons.map((c) => [c.id, c]));
  // Candidate and control indices in each experiment's own benchmark record.
  for (const [id, trial, control] of [
    ["rvat-transfer", 0, 2],
    ["leo-loss", 1, 0],
    ["sofc-voltage", 0, 1],
    ["alloy-hardness", 0, 1],
    ["carbon-sampling", 0, 1],
  ]) {
    const s = components[id];
    const a = s.benchmarks[trial].expected;
    const b = s.benchmarks[control].expected;
    assert.equal(a.count, b.count);
    assert.ok(a.mae < b.mae, id);
    assert.equal(s.matrix.status, "Empirically supported (component only)");
  }
  const latency = components["leo-rtt"];
  assert.ok(latency.benchmarks[1].expected.mae > latency.benchmarks[0].expected.mae);
  assert.equal(latency.matrix.status, "Not supported");
  // A slightly lower sample error does not establish a general forecast advantage.
  const udp = components["leo-download"];
  assert.ok(udp.benchmarks[1].expected.mae < udp.benchmarks[0].expected.mae);
  assert.match(udp.protocol.reference, /inconclusive/i);
  assert.equal(udp.matrix.status, "Inconclusive");
});

test("combined input extremes respect resource bounds or fail before plotting", () => {
  for (const s of labs) {
    const extremes = s.inputs.map((f) => (f.options ? Object.keys(f.options) : [f.min, f.max]));
    let cases = [{}];
    s.inputs.forEach((field, i) => {
      cases = cases.flatMap((c) => extremes[i].map((v) => ({ ...c, [field.key]: v })));
    });
    for (const values of cases) {
      if (s.id === "ocean-energy" && values.cutIn >= values.cutOut) {
        assert.throws(() => evaluate(s.id, values), /Cut-in/);
        continue;
      }
      const m = evaluate(s.id, values).metrics;
      if (s.id === "aurora-leo") {
        assert.ok(m.goodput <= m.scheduled && m.scheduled <= values.capacity);
        assert.ok(m.availability >= 0 && m.availability <= 100 - values.common);
      } else if (s.id === "flux-logic") {
        assert.equal(m.passed + m.failed, 8);
        assert.ok(m.gateErrors >= 0 && m.gateErrors <= 24);
      } else if (s.id === "camel") {
        assert.ok(m.cooling >= 0 && m.cooling <= m.overhead);
        near(m.electric + m.residual, 12.2);
        near(m.facility, m.overhead + 24 * values.it);
      } else if (s.id === "ocean-energy") {
        assert.ok(m.net <= m.gross && m.gross <= m.shaft && m.shaft <= m.flow);
        near(m.gross + m.loss, m.shaft);
      } else if (s.id === "manta") {
        assert.ok(m.lithium >= 0 && m.lithium <= m.feed);
        near(m.total, m.cleanup + m.pump + 250);
        near(m.margin, m.sales - m.addedCost);
      } else if (s.id === "engineering-metals") {
        assert.ok(m.survival >= 0 && m.survival <= m.control + 1e-12 && m.control <= 100);
        assert.ok(m.tau > 0 && m.hazard >= 0);
      } else if (s.id === "electromagnetic-interrogation") {
        assert.equal(m.acquired, 17 + values.budget);
        assert.ok(m.flagged >= 0 && m.flagged <= m.acquired);
        assert.ok(m.mae >= 0 && m.peak >= 0);
      }
    }
  }
});

test("AURORA fixed policies, crossover and constrained gateway conservation", () => {
  for (const [capacity, count] of [
    [20, 1],
    [60, 2],
    [100, 3],
    [140, 4],
  ])
    assert.equal(evaluate("aurora-leo", { capacity }).metrics.links, count);
  assert.equal(evaluate("aurora-leo", { penalty: 4.599 }).metrics.links, 2);
  assert.equal(evaluate("aurora-leo", { penalty: 4.601 }).metrics.links, 1);
  for (const route of ["shared", "split"]) {
    for (let capacity = 10; capacity <= 140; capacity++) {
      const { tables, metrics } = evaluate("aurora-leo", { capacity, route });
      for (const [i, row] of tables[0].rows.entries()) {
        // Independent bounds from cut capacities of each gateway.
        const branch = (rate) => Math.min(capacity / 2, rate);
        // With three links, either gateway could benefit more from the extra branch.
        const split = [
          branch(40),
          branch(40) + branch(35),
          Math.max(branch(65) + branch(35), branch(40) + branch(50)),
          branch(65) + branch(50),
        ];
        const cap = route === "shared" ? Math.min(capacity, [40, 75, 100, 115][i]) : split[i];
        near(row[1], cap * [0.98, 0.96, 0.94, 0.92][i]);
        near(row[2], (cap / capacity) * 100);
        near(row[7], cap);
        assert.ok(row[1] <= capacity && row[2] <= 100);
        near(row[1] * row[4], row[3]);
      }
      assert.ok(metrics.availability <= 99);
    }
  }
  for (const [failure, common, availability] of [
    [0, 0, 100],
    [100, 0, 0],
    [0, 100, 0],
    [0, 5, 95],
  ])
    near(evaluate("aurora-leo", { failure, common }).metrics.availability, availability);
});

test("AURORA separates gateway allocation and payload from availability", () => {
  const baseline = evaluate("aurora-leo");
  const down = evaluate("aurora-leo", { common: 100 });
  for (const [i, energy] of [0.306, 0.278, 0.355, 0.435].entries()) {
    assert.equal(+baseline.tables[0].rows[i][4].toFixed(3), energy);
  }
  assert.equal(down.metrics.scheduled, 60);
  assert.equal(down.metrics.goodput, 57.6);
  assert.equal(down.metrics.availability, 0);
  assert.match(down.interpretation, /zero availability/);
  const rare = evaluate("aurora-leo", { common: 85, failure: 99.99999999999999 }).metrics;
  assert.ok(rare.availability > 0 && rare.availability < 1e-13);
  const split = evaluate("aurora-leo", { capacity: 90.5, route: "split" });
  const row = split.chart.rows.find(([capacity]) => capacity === 90.5);
  assert.equal(row[3], split.metrics.goodput);
});

test("Flux gates and propagated arithmetic match independent truth tables", () => {
  const { tables } = evaluate("flux-logic");
  assert.deepEqual(
    tables[0].rows.map((row) => row.slice(2, -1).join("")),
    ["010101", "011010", "011010", "101001"],
  );
  for (const [a, b, c, , , sum, carry] of tables[1].rows) assert.equal(sum + 2 * carry, a + b + c);
  const flipped = evaluate("flux-logic", { fault: "flip" });
  for (const [i, row] of flipped.tables[1].rows.entries()) {
    assert.notEqual(row[5], tables[1].rows[i][5]);
    assert.equal(row[6], tables[1].rows[i][6]);
  }
  assert.equal(evaluate("flux-logic", { drift: 0.5 }).metrics.failed, 0);
  assert.ok(evaluate("flux-logic", { drift: -0.5 }).metrics.gateErrors > 0);
});

test("Flux Logic uses inclusive comparisons and strict positive-margin windows", () => {
  for (const drift of [-1, -0.5, -0.499, 0, 0.5, 0.501, 1]) {
    const { tables, metrics } = evaluate("flux-logic", { drift });
    for (const [a, b, and, nand, or, nor, xor, xnor] of tables[0].rows) {
      const sum = (a ? 2 : 1) + (b ? 2 : 1);
      assert.equal(and, +(sum >= 3.5 + drift));
      assert.equal(or, +(sum >= 2.5 + drift));
      assert.deepEqual([nand, nor, xnor], [1 - and, 1 - or, 1 - xor]);
    }
    assert.equal(metrics.gateErrors === 0, drift > -0.5 && drift <= 0.5);
  }
  const edge = evaluate("flux-logic", { drift: -0.5 });
  assert.deepEqual(edge.metrics, {
    passed: 1,
    failed: 7,
    gateErrors: 10,
    worstAdder: 7,
    worstGates: 10,
  });
  assert.deepEqual(
    edge.tables[1].rows.map((r) => r[5] + 2 * r[6]),
    Array(8).fill(3),
  );
});

test("CAMEL power, heat allocation and fuel budgets remain separate", () => {
  for (const [load, voltage, loss] of [
    [50, 0.5, 1],
    [700, 0.7, 100],
    [1000, 0.5, 400],
  ]) {
    const m = evaluate("camel", { load, voltage, efficiency: 35, coolingShare: 100 }).metrics;
    near(m.loss, loss);
    near(m.supply - m.loss, load);
    near(m.cooling, m.overhead);
    near(m.electric, 4.27);
    near(m.electric + m.residual, 12.2);
  }
  const m = evaluate("camel", { it: 1200, pue: 1.5, referencePue: 1 }).metrics;
  near(m.change, -80);
  near(m.facility - m.overhead, 28800);
});

test("CAMEL Table 5 separates IT and overhead changes within each workload", () => {
  for (const [params, savings] of [
    [{}, [4800, 8160, 12960]],
    [{ referencePue: 1.15, it: 900, pue: 1.08 }, [2400, 1872, 4272]],
    [{ referencePue: 1.09 }, [4800, -1680, 3120]],
    [{ referencePue: 1.02, it: 750, pue: 1.36 }, [6000, -6000, 0]],
  ]) {
    const run = evaluate("camel", params);
    run.tables[0].rows[2].slice(1).forEach((x, i) => near(x, savings[i]));
    const { change, facility, reference } = run.metrics;
    near(change, (100 * savings[2]) / reference);
    if (!savings[2]) assert.equal(change, 0);
    for (const coolingShare of [0, 100]) {
      const m = evaluate("camel", { ...params, coolingShare }).metrics;
      assert.equal(m.facility, facility);
      near(m.cooling, coolingShare ? m.overhead : 0);
    }
  }
});

test("Ocean kinetic flux scales cubically and never overdraws the rotor resource", () => {
  for (const speed of [0, 0.45, 0.5, 1, 2, 3.99, 4, 5]) {
    const m = evaluate("ocean-energy", { speed, auxiliary: 5 }).metrics;
    near(m.flow, 5.125 * speed ** 3);
    assert.ok(m.net <= m.gross && m.gross <= m.shaft && m.shaft <= (m.flow * 16) / 27);
    near(m.gross + m.loss, m.shaft);
    near(m.daily / 24, m.gross - 5);
    assert.equal(m.gross === 0, speed < 0.5 || speed >= 4);
  }
  assert.throws(() => evaluate("ocean-energy", { cutIn: 2, cutOut: 2 }), /Cut-in/);
  assert.throws(() => evaluate("ocean-energy", { capture: 0.6 }));
});

test("Ocean sweep includes sub-grid operating limits and exact shutdown", () => {
  const { chart, metrics } = evaluate("ocean-energy", {
    speed: 2.017,
    cutIn: 2.012,
    cutOut: 2.022,
    auxiliary: 1,
  });
  const at = (v) => chart.rows.find(([x]) => x === v);
  assert.equal(at(2)[3], -1);
  assert.ok(at(2.012)[3] > 0);
  near(at(2.017)[3], 1.64 * 2.017 ** 3 - 1);
  assert.equal(at(2.017)[3], metrics.net);
  assert.equal(at(2.022)[3], -1);
  assert.equal(chart.leftLimits[0][3], -1);
  near(chart.leftLimits[1][3], 1.64 * 2.022 ** 3 - 1);
  const ideal = evaluate("ocean-energy", { capture: 16 / 27, efficiency: 100, area: 27 }).metrics;
  near(ideal.gross, 65.6);
  assert.equal(ideal.loss, 0);
});

test("MANTA pressure work, material limits and losses remain visible", () => {
  for (const recovery of [0, 1, 10, 50, 100]) {
    const m = evaluate("manta", { recovery, speed: 0 }).metrics;
    near(m.pump, 1e9 / 0.7 / 3.6e6);
    near(m.total - m.cleanup, 250 + m.pump);
    near(m.lithium, 0.038 * recovery);
    assert.ok(m.lithium <= m.feed);
    near(m.margin, m.sales - m.addedCost);
    near(m.fee + m.margin, 4128);
    near(m.towing, 0);
  }
  assert.ok(evaluate("manta", { price: 1 }).metrics.threshold > 100);
  assert.equal(evaluate("manta", { price: 0 }).metrics.threshold, null);
});

test("MANTA preserves full recovery, zero revenue and signed break-even outcomes", () => {
  const full = evaluate("manta", { flow: 43, recovery: 100 }).metrics;
  assert.equal(full.lithium, full.feed);
  const zero = evaluate("manta", { price: 0, tariff: 0 }).metrics;
  assert.equal(zero.threshold, null);
  assert.equal(zero.margin, 0);
  const { threshold } = evaluate("manta").metrics;
  const balanced = evaluate("manta", { recovery: threshold });
  assert.equal(balanced.metrics.margin, 0);
  assert.equal(balanced.chart.rows.find(([x]) => x === threshold)[3], 0);
  for (const [recovery, sales] of [
    [1, 1.81944],
    [10, 18.1944],
    [50, 90.972],
  ]) {
    const m = evaluate("manta", { recovery }).metrics;
    near(m.sales, sales);
    near(m.pump / 20, 19.84126984126984);
    near(m.margin, sales - 64.68253968253968);
    near(m.drag, 4.1);
    near(m.towing, 16.4);
  }
});

test("the simulation and model packages pin their actual source, preserve evidence and reject stale files", async () => {
  for (const s of labs) {
    const sources = Object.fromEntries(sourcePaths(s).map((path) => [path, read("labs/" + path)]));
    assert.equal(await sourceDigest(sources), s.sourceSha256, s.id);
    const run = { inputs: defaults(s), result: evaluate(s.id) };
    assert.deepEqual(report(s, run).dataset, s.dataset);
    for (const key of ["title", "license", "conditions", "use", "limits", "url"]) {
      assert.ok(s.dataset[key] && csv(s, run).includes(s.dataset[key]));
    }
    const build = async () =>
      new Uint8Array(await (await buildPackage(s, run, (path) => sources[path])).arrayBuffer());
    assert.deepEqual(await build(), await build());
    await assert.rejects(
      buildPackage(s, run, () => "stale"),
      /Source revision/,
    );
  }
});

test("AURORA conserves every arrival during congestion, blackout and recovery", () => {
  for (const route of ["shared", "split"])
    for (const capacity of [10, 40, 60, 140]) {
      const { tables, metrics } = evaluate("aurora-leo", { capacity, route });
      let previous = 0;
      for (const [t, service, sent, dropped, q] of tables[1].rows) {
        assert.equal(service, t === 3 || t === 4 ? 0 : metrics.goodput);
        assert.ok(q >= 0 && q <= 60 && dropped >= 0 && sent >= 0 && sent <= service);
        near(previous + 40, sent + dropped + q);
        if (dropped > 0) assert.equal(q, 60);
        previous = q;
      }
      for (const [, sent, dropped, q] of tables[2].rows) near(sent + dropped + q, 320);
    }
  const cases = evaluate("aurora-leo").tables[2].rows;
  assert.deepEqual(cases[0], [0, 320, 0, 0]);
  near(cases[3][1], 80 + 3 * 57.6);
  near(cases[3][2], 60);
  near(cases[3][3], 60 - 3 * 17.6);
  assert.deepEqual(evaluate("aurora-leo", { common: 100 }).tables[2].rows, cases);
});

test("Flux bounds cover threshold equality, the adjacent float, faults and clipped endpoints", () => {
  const at = evaluate("flux-logic", { drift: 0.5 }).metrics;
  assert.equal(at.gateErrors, 0);
  assert.equal(at.worstGates, 10);
  assert.equal(evaluate("flux-logic", { drift: 0.5 + Number.EPSILON / 2 }).metrics.gateErrors, 10);
  for (const fault of ["none", "flip"])
    for (const drift of [-1, -0.625, -0.375, 0.375, 0.5, 1]) {
      const { tables, metrics } = evaluate("flux-logic", { fault, drift });
      const points = tables[2].rows;
      const low = Math.max(-1, drift - 0.125),
        high = Math.min(1, drift + 0.125);
      assert.equal(points[0][0], low);
      assert.equal(points.at(-1)[0], high);
      const counts = [];
      for (let d = low; d <= high; d += 1 / 64)
        counts.push(evaluate("flux-logic", { fault, drift: d }).metrics);
      assert.equal(metrics.worstGates, Math.max(...counts.map((x) => x.gateErrors)));
      assert.equal(metrics.worstAdder, Math.max(...counts.map((x) => x.failed)));
    }
});

test("CAMEL bounds preserve the reference and expose reversals and work parity", () => {
  for (const it of [1, 800, 1000, 2000]) {
    const { metrics: m, tables } = evaluate("camel", { it, pue: 1.5 });
    near(m.workParity, it / 10);
    near(m.minSaving, 36 * (1000 - Math.min(2000, it * 1.1)));
    near(m.maxSaving, 36 * (1000 - Math.max(1, it * 0.9)));
    for (const [load, facility, saving, parity] of tables[2].rows) {
      assert.ok(load >= 1 && load <= 2000);
      near(facility + saving, m.reference);
      near((facility * 100) / parity, m.reference);
    }
    if (it === 1000) assert.ok(m.minSaving < 0 && m.maxSaving > 0);
  }
});

test("Ocean integrates net imports and enforces restart delay even after successive trips", () => {
  const { tables, metrics } = evaluate("ocean-energy", { auxiliary: 1 });
  const history = tables[1].rows;
  assert.deepEqual(
    history.map((row) => row[2]),
    ["Active", "Active", "Trip", "Restart delay", "Active", "Parked"],
  );
  near(metrics.energy, 13.12 * 2 + 1.64 - 6);
  near(metrics.control - metrics.energy, 13.12);
  for (const speed of [0, 0.5, 2, 3.99, 4, 5]) {
    const { metrics: m, tables } = evaluate("ocean-energy", { speed, auxiliary: 5 });
    let sum = 0,
      previous = 0;
    for (const [, v, , instant, net, total] of tables[1].rows) {
      near(net, previous >= 4 ? -5 : instant);
      if (v >= 4 || v < 0.5) near(net, -5);
      sum += net;
      near(total, sum);
      previous = v;
    }
    near(m.energy, sum);
    assert.ok(m.energy <= m.control);
  }
  near(evaluate("ocean-energy", { speed: 5, cutOut: 1, auxiliary: 4 }).metrics.energy, -24);
});

test("UNH-RVAT keeps the complete pinned tow series and missing uncertainties", () => {
  assert.equal(observations.length, 31);
  assert.equal(
    createHash("sha256").update(JSON.stringify(observations)).digest("hex"),
    "e45a85bd7375b766229684a7afcb80f627c080fdcfb7f5eda21818f71a3433a2",
  );
  const { tables, metrics } = evaluate("ocean-energy", { capture: 0.15 });
  const rows = tables.at(-1).rows;
  assert.deepEqual(
    rows.map((row) => row.slice(0, 5)),
    observations,
  );
  assert.deepEqual(
    rows.filter((row) => row[4] === null).map((row) => row[0]),
    [27, 28, 29, 30],
  );
  assert.ok(rows[0][3] < 0 && rows.some((row) => row.at(-1) < 0));
  for (const [i, row] of rows.entries()) {
    assert.equal(row[0], i);
    near(row[5], 0.15);
    near(row[6], 0.15 - row[3]);
  }
  // Decimal arithmetic on the original CSV, including the negative run.
  near(metrics.bias, 0.023062371813209795);
  near(metrics.mae, 0.08584245366534203);
  near(metrics.rmse, 0.09693117649621577);
  const parked = evaluate("ocean-energy", { speed: 0, efficiency: 0, capture: 0.15 });
  assert.deepEqual(parked.tables.at(-1).rows, rows);
  const zero = evaluate("ocean-energy", { capture: 0 }).metrics;
  near(zero.bias, -0.1269376281867902);
  near(zero.mae, 0.12860442779324176);
  near(zero.rmse, 0.15804094859553834);
});

test("MANTA energy-only corners bound all interior cases without lifting physical limits", () => {
  for (const pressure of [0, 50, 200])
    for (const recovery of [0, 10, 36, 100]) {
      const { metrics: m, tables } = evaluate("manta", { pressure, recovery });
      assert.ok(m.minMargin <= m.margin && m.margin <= m.maxMargin);
      const values = [];
      for (let p = Math.max(0, pressure - 10); p <= Math.min(200, pressure + 10); p++) {
        for (let r = Math.max(0, recovery - 5); r <= Math.min(100, recovery + 5); r++) {
          const pumpJoules = (p * 1000 * 20000) / 0.7;
          values.push(r * 1.81944 - 25 - pumpJoules / 36000000);
        }
      }
      for (const [r, p] of tables[1].rows) assert.ok(r >= 0 && r <= 100 && p >= 0 && p <= 200);
      near(m.minMargin, Math.min(...values));
      near(m.maxMargin, Math.max(...values));
    }
  const { minMargin, maxMargin } = evaluate("manta", { recovery: 36 }).metrics;
  assert.ok(minMargin < 0 && maxMargin > 0);
  assert.ok(evaluate("manta").metrics.maxMargin < 0);
});

test("DSEP covers every executable study with linked variables, provenance and replay metadata", () => {
  for (const s of labs) {
    const p = s.protocol;
    for (const key of ["basis", "aim", "apparatus", "analysis", "rule", "reference", "control"])
      assert.ok(p[key].length > 20);
    for (const key of ["background", "objective", "finding", "roadmap"])
      assert.ok(p.laboratory[key].length > 20);
    assert.ok(p.steps.length >= 3);
    assert.ok(p.vary.length && p.vary.every((key) => s.inputs.some((i) => i.key === key)));
    assert.ok(p.observe.length && p.observe.every((key) => s.outputs.some((o) => o.key === key)));
    const run = {
      inputs: defaults(s),
      result: evaluate(s.id),
      timestamp: "2026-12-31T01:00:00.000Z",
    };
    const record = report(s, run);
    assert.equal(record.labId, s.id);
    assert.equal(record.experimentId, s.id);
    assert.equal(record.experimentVersion, "1.0.0");
    assert.equal(record.protocol, "DSEP v1.0");
    assert.equal(record.objective, p.aim);
    assert.equal(record.timestamp, run.timestamp);
    assert.equal(record.referenceConclusion, p.reference);
    assert.equal(record.doi, s.doi);
    assert.equal(record.maturityEvidence, p.basis);
    assert.ok(record.runConclusion.length > 20);
    const previous = {
      ...record,
      timestamp: "2030-01-01T00:00:00Z",
      runConclusion: "Imported claim",
      results: {},
    };
    const input = parseConfig(s, JSON.stringify(previous));
    assert.deepEqual(input, run.inputs);
    assert.equal(
      report(s, { inputs: input, result: evaluate(s.id, input) }).runConclusion,
      record.runConclusion,
    );
    const text = csv(s, run);
    assert.ok(text.includes(record.runConclusion) && text.includes(run.timestamp));
  }
});

function outcome(id, overrides = {}) {
  const s = labs.find((s) => s.id === id);
  const inputs = { ...defaults(s), ...overrides };
  return report(s, { inputs, result: evaluate(id, inputs) }).runConclusion;
}

test("DSEP AURORA distinguishes saturated rates, scores, forced losses and zero availability", () => {
  assert.match(outcome("aurora-leo"), /57.6 Mbps.*exceeds.*55.2 Mbps.*drops 20 Mbit/);
  assert.match(outcome("aurora-leo", { capacity: 115 }), /falls below/);
  assert.match(outcome("aurora-leo", { capacity: 1800 / 23 }), /equals/);
  assert.match(outcome("aurora-leo", { capacity: 78.26087 }), /72.0000004/);
  assert.match(outcome("aurora-leo", { common: 100 }), /rules out delivery/);
  assert.match(outcome("aurora-leo", { penalty: 6 }), /exceeds/);
});

test("DSEP Flux checks decimal equality, guard margins and fault propagation separately", () => {
  for (const [andThreshold, orThreshold, drift, errors] of [
    [3.1, 2.1, -0.1, 10],
    [3.7, 2.7, 0.3, 0],
    [3.7, 2.7, 0.30000000000000004, 10],
    [3.5, 2.5, 5e-324, 0],
    [3.075, 2.075, -0.075, 10],
  ]) {
    const result = evaluate("flux-logic", { andThreshold, orThreshold, drift });
    assert.equal(result.metrics.gateErrors, errors);
    assert.equal(result.chart.rows.find((row) => row[0] === drift)[2], errors);
  }
  assert.equal(evaluate("flux-logic", { drift: 0.37500000000000006 }).metrics.worstGates, 10);
  assert.match(
    outcome("flux-logic", { fault: "flip" }),
    /All 24 gate outputs match.*8 of 8 additions fail/,
  );
  assert.match(outcome("flux-logic", { drift: 0.5 }), /All eight additions match.*10 gate errors/);
  assert.match(outcome("flux-logic", { drift: -0.5 }), /10 of 24 gate outputs fail.*7 of 8/);
});

test("DSEP CAMEL separates equality, savings and demand interval reversals", () => {
  assert.match(outcome("camel"), /falls by 36%.*64%/);
  assert.match(outcome("camel", { it: 1000, pue: 1.5 }), /unchanged.*both gains and losses/);
  assert.match(outcome("camel", { it: 2000, pue: 2 }), /rises.*remain negative/);
});

test("DSEP Ocean handles trips, zero output, active imports and invalid controls", () => {
  assert.match(outcome("ocean-energy"), /Inside.*generates 13.12 kW.*27.88 kWh.*41 kWh/);
  assert.match(outcome("ocean-energy", { speed: 4 }), /Outside.*net power is zero/);
  assert.match(outcome("ocean-energy", { speed: 4, auxiliary: 1 }), /Outside.*imports 1 kW/);
  assert.match(outcome("ocean-energy", { auxiliary: 15 }), /Inside.*imports 1.88 kW/);
  assert.throws(() => outcome("ocean-energy", { cutIn: 4, cutOut: 4 }), /Cut-in/);
});

test("DSEP MANTA preserves negative margins, uncertain signs and undefined thresholds", () => {
  assert.match(outcome("manta"), /fall short.*remain negative.*unresolved/);
  assert.match(outcome("manta", { recovery: 50 }), /exceed.*remain positive.*unresolved/);
  assert.match(outcome("manta", { recovery: 36 }), /both gains and losses/);
  assert.match(outcome("manta", { price: 1 }), /full recovery is insufficient/);
  assert.match(outcome("manta", { price: 0 }), /Zero potential sales/);
  assert.match(outcome("manta", { price: 0, tariff: 0 }), /balance.*no unique threshold/);
  assert.match(
    outcome("manta", { recovery: evaluate("manta").metrics.threshold }),
    /Sales balance/,
  );
});
