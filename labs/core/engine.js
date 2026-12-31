// No browser dependencies. Use the same path for the UI, imports and verification.
export function defaults(study) {
  return Object.fromEntries(study.inputs.map((field) => [field.key, field.default]));
}

export function validate(study, values) {
  if (
    !values ||
    typeof values !== "object" ||
    Array.isArray(values) ||
    Object.keys(values).length !== study.inputs.length
  ) {
    throw new Error("Supply exactly the parameters for this model version.");
  }
  for (const field of study.inputs) {
    const value = values[field.key];
    if (!Object.hasOwn(values, field.key)) throw new Error("Missing " + field.label);
    if (field.options) {
      if (typeof value !== "string" || !Object.hasOwn(field.options, value))
        throw new Error("Choose a valid option for " + field.label);
    } else if (
      !Number.isFinite(value) ||
      value < field.min ||
      value > field.max ||
      (field.integer && !Number.isInteger(value))
    ) {
      throw new RangeError(
        `${field.label} must be ${field.integer ? "an integer " : ""}between ${field.min} and ${field.max} ${field.unit}.`,
      );
    }
  }
}

export function calculate(study, model, values) {
  if (model.version !== study.modelVersion)
    throw new Error("Model version mismatch. Refresh this page.");
  validate(study, values);
  const result = model.run({ ...values });
  const { metrics, chart, tables } = result;
  for (const { key, nullable, exact } of study.outputs) {
    const value = metrics[key];
    if (nullable && value === null) continue;
    if (!Number.isFinite(value) || (exact && !Number.isInteger(value)))
      throw new Error("Undefined numerical result for " + key);
  }
  if (chart.rows.length < 2 || chart.rows.some((row, i) => i && row[0] <= chart.rows[i - 1][0]))
    throw new Error("Sweep coordinates must increase.");
  for (const row of [...chart.rows, ...(chart.leftLimits ?? [])]) {
    if (row.length !== chart.columns.length || !row.every(Number.isFinite))
      throw new Error("Invalid sweep data.");
  }
  if (study.labId) {
    const residuals = result.residuals;
    if (
      !result.conclusion ||
      residuals?.rows.length !== chart.rows.length ||
      residuals.unit !== (chart.unit === "%" ? "percentage points" : chart.unit) ||
      metrics.count !== chart.rows.length ||
      chart.rows.some(([x, predicted, observed], i) => {
        const row = residuals.rows[i];
        return (
          !row ||
          row.length !== 2 ||
          row[0] !== x ||
          !Number.isFinite(row[1]) ||
          row[1] !== predicted - observed
        );
      })
    )
      throw new Error("Inconsistent empirical comparison.");
    if (
      chart.uncertainty &&
      (chart.uncertainty.length !== metrics.count ||
        chart.uncertainty.some((u) => u !== null && (!Number.isFinite(u) || u < 0)))
    )
      throw new Error("Invalid measurement uncertainties.");
  }
  for (const { columns, rows } of tables) {
    if (
      !rows.length ||
      rows.some(
        (row) =>
          row.length !== columns.length ||
          row.some((x) => x !== null && typeof x !== "string" && !Number.isFinite(x)),
      )
    ) {
      throw new Error("Invalid result table.");
    }
  }
  return result;
}

// Absolute tolerance is in the output unit. Null means an explicitly undefined ratio.
export function verify(study, model) {
  if (!study.benchmarks.length) throw new Error("No benchmark cases available.");
  const { absolute, relative } = study.tolerance;
  if (![absolute, relative].every((t) => Number.isFinite(t) && t >= 0))
    throw new Error("Invalid benchmark tolerances.");
  for (const benchmark of study.benchmarks) {
    const params = { ...defaults(study), ...benchmark.inputs };
    const { metrics } = calculate(study, model, params);
    const checks = Object.entries(benchmark.expected);
    if (!checks.length) throw new Error("Empty benchmark case.");
    for (const [key, expected] of checks) {
      const actual = metrics[key];
      const output = study.outputs.find((o) => o.key === key);
      if (!output) throw new Error("Unknown benchmark output " + key);
      const matches =
        actual === expected ||
        (!output.exact &&
          Number.isFinite(actual) &&
          Number.isFinite(expected) &&
          Math.abs(actual - expected) <= absolute + relative * Math.abs(expected));
      if (!matches)
        throw new Error(
          `Benchmark failed for ${benchmark.name}, ${key}. Expected ${expected}, received ${actual}.`,
        );
    }
  }
}
