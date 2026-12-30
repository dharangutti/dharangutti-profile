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
      if (!Object.hasOwn(field.options, value) || typeof value !== "string")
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
  for (const { key } of study.outputs) {
    if (!Object.hasOwn(metrics, key) || !(metrics[key] === null || Number.isFinite(metrics[key])))
      throw new Error("Undefined numerical result for " + key);
  }
  for (const { columns, rows } of [chart, ...tables]) {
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
    for (const [key, expected] of Object.entries(benchmark.expected)) {
      const actual = metrics[key];
      const output = study.outputs.find((o) => o.key === key);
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
