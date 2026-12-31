// Offline runner for the extracted archive. Never imported by the website.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { calculate, verify } from "./engine.js";
import { parseConfig, report } from "./files.js";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const study = JSON.parse(read("study.json"));
const inputs = parseConfig(study, read("config.json"));
const model = await import("../models/" + study.id + ".js");
verify(study, model);
const result = calculate(study, model, inputs);
const { absolute, relative } = study.tolerance;

function check(actual, expected, path) {
  if (typeof expected === "number") {
    const exact = study.outputs.some((o) => o.exact && path === "result.metrics." + o.key);
    const tolerance = exact ? 0 : absolute + relative * Math.abs(expected);
    assert.ok(
      Number.isFinite(actual) && Math.abs(actual - expected) <= tolerance,
      path + " expected " + expected + ", got " + actual,
    );
  } else if (expected !== null && typeof expected === "object") {
    assert.equal(Array.isArray(actual), Array.isArray(expected), path);
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), path);
    for (const key of Object.keys(expected)) check(actual[key], expected[key], path + "." + key);
  } else assert.equal(actual, expected, path);
}

check(result, JSON.parse(read("expected.json")), "result");
const record = JSON.parse(read("record.json"));
check(report(study, { inputs, result, timestamp: record.timestamp }), record, "record");
console.log(study.id, model.version, "benchmarks and replay passed");
