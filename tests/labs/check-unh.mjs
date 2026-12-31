// Optional offline check against the original numeric CSV. No network access.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import registry from "../../_data/labs.json" with { type: "json" };
import { observations } from "../../labs/data/unh-rvat.js";

const { dataset } = registry.studies.find((s) => s.id === "ocean-energy");
const bytes = readFileSync(process.argv[2]);
assert.equal(
  createHash("sha256").update(bytes).digest("hex"),
  dataset.sha256,
  "Unexpected source CSV",
);
const [header, ...records] = bytes.toString().trimEnd().split(/\r?\n/);
const columns = header.split(",");
const fields = ["run", "mean_tow_speed", "mean_tsr", "mean_cp", "exp_unc_cp"];
const rows = records.map((line) => {
  const values = line.split(",");
  return fields.map((field) => {
    const value = values[columns.indexOf(field)];
    return value === "NaN" ? null : Number(value);
  });
});
assert.deepEqual(rows, observations);
console.log(rows.length, "runs match the pinned UNH-RVAT data");
