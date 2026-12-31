import { road } from "../data/road.js";
import { compare, summarize } from "./comparison.js";

// Dates label measurement days only. There are no invented values between them.
export function forecast(series, quantity, unit, { training, method }) {
  const data = road[series];
  const means = data.map(([, n, sum]) => sum / n);
  const baseline = means.slice(0, training).reduce((s, v) => s + v, 0) / training;
  const pairs = [],
    rows = [];
  data.forEach(([day, n, , min, max], i) => {
    const x = (Date.parse(day) - Date.parse(data[0][0])) / 86400000;
    const observation = means[i];
    const prediction = i < training ? null : method === "previous" ? means[i - 1] : baseline;
    rows.push([
      day,
      x,
      i < training ? "Calibration" : "Test",
      n,
      min,
      max,
      observation,
      prediction,
    ]);
    if (prediction !== null) pairs.push({ x, prediction, observation });
  });
  const result = compare(pairs, "Days since " + data[0][0], quantity, unit);
  const errorUnit = unit === "%" ? "percentage points" : unit;
  result.tables.push({
    title: "Daily sample · measured ranges and mean (" + unit + ")",
    columns: ["Date", "Day", "Split", "Windows", "Minimum", "Maximum", "Observed", "Forecast"],
    rows,
  });
  const direction =
    result.metrics.bias > 0 ? "high" : result.metrics.bias < 0 ? "low" : "unbiased in this sample";
  return {
    ...result,
    interpretation: `The ${method === "previous" ? "previous-date forecast" : "frozen calibration mean"} is ${direction} on average. Each point is a sampled day. Lines across gaps are visual guides only.`,
    conclusion:
      summarize(result.metrics, errorUnit) +
      " These are end-to-end Starlink errors. They cannot establish a multi-link scheduling benefit.",
  };
}
