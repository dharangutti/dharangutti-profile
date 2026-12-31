// Each row represents one matched physical quantity. Unweighted, no imputation.
export function compare(points, axis, quantity, unit) {
  if (points.length < 2) throw new Error("Insufficient paired observations.");
  let signed = 0,
    absolute = 0,
    squared = 0;
  const rows = [],
    errors = [],
    pairs = [];
  for (const { x, prediction, observation, uncertainty } of points) {
    if (
      ![x, prediction, observation].every(Number.isFinite) ||
      (rows.length && x <= rows.at(-1)[0])
    )
      throw new Error("Invalid measurement pair.");
    if (uncertainty != null && (!Number.isFinite(uncertainty) || uncertainty < 0))
      throw new Error("Invalid measurement uncertainty.");
    const error = prediction - observation;
    signed += error;
    absolute += Math.abs(error);
    squared += error ** 2;
    rows.push([x, prediction, observation]);
    errors.push([x, error]);
    pairs.push([x, prediction, observation, error]);
  }
  const n = rows.length;
  const chart = { title: quantity, columns: [axis, "Predicted", "Observed"], unit, rows };
  if (points.some((p) => p.uncertainty != null))
    chart.uncertainty = points.map((p) => p.uncertainty ?? null);
  const metrics = { mae: absolute / n, rmse: Math.sqrt(squared / n), bias: signed / n, count: n };
  const residuals = {
    title: "Predicted minus observed",
    columns: [axis, "Residual"],
    unit: unit === "%" ? "percentage points" : unit,
    rows: errors,
  };
  const tables = [
    {
      title: "Matched observations and signed errors",
      columns: [axis, `Predicted (${unit})`, `Observed (${unit})`, `Residual (${residuals.unit})`],
      rows: pairs,
    },
  ];
  return { metrics, chart, residuals, tables };
}

export function summarize({ count, mae, rmse, bias }, unit) {
  const n = (v) => Number(v.toPrecision(6));
  return `Across ${count} pairs, MAE is ${n(mae)} ${unit}, RMSE is ${n(rmse)} ${unit} and bias is ${n(bias)} ${unit}.`;
}
