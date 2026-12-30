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
  assert.equal(labs.length, 5);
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
    assert.equal(item.textContent.includes(tag), Boolean(s.url));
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
    const content = csv(s, { inputs: input, result: run(input) });
    assert.ok(content.includes(s.modelVersion) && content.includes(s.doi));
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
