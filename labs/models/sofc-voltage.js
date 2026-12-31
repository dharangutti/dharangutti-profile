import { curves } from "../data/sofc.js";
import { compare, summarize } from "../core/comparison.js";

export const version = "1.0.0";

export function run({ temperature, method }) {
  const curve = curves[temperature];
  const pairs = [];
  const calibration = [];
  for (let i = 0; i < curve.length; i++) {
    const [x, observation] = curve[i];
    if (i % 2 === 0) {
      const used = method === "local" || i === 0 || i === curve.length - 1;
      calibration.push([x, observation, used ? "Calibration" : "Unused"]);
      continue;
    }
    const [left, low] = method === "local" ? curve[i - 1] : curve[0];
    const [right, high] = method === "local" ? curve[i + 1] : curve.at(-1);
    const prediction = low + ((high - low) * (x - left)) / (right - left);
    pairs.push({ x, prediction, observation });
  }
  const result = compare(pairs, "Current (A)", "Corrected SOFC voltage", "V");
  result.tables.push({
    title: "Even tenths · measured calibration candidates",
    columns: ["Current (A)", "Corrected voltage (V)", "Role"],
    rows: calibration,
  });
  const direction =
    result.metrics.bias > 0
      ? "overpredicts"
      : result.metrics.bias < 0
        ? "underpredicts"
        : "matches";
  return {
    ...result,
    interpretation: `At ${temperature} °C the ${method === "local" ? "local line" : "endpoint chord"} ${direction} the test mean. Only the odd tenths enter the error calculation.`,
    conclusion:
      summarize(result.metrics, "V") +
      " This is within-sweep voltage reconstruction. It does not measure net fuel efficiency or CAMEL savings.",
  };
}
