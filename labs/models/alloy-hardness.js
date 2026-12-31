import { hardness } from "../data/hardness.js";
import { compare, summarize } from "../core/comparison.js";

export const version = "1.0.0";

export function run({ temperature, method }) {
  const readings = hardness[temperature].map(([time, ...indents]) => {
    const mean = indents.reduce((a, b) => a + b, 0) / indents.length;
    const sd = Math.sqrt(indents.reduce((a, b) => a + (b - mean) ** 2, 0) / (indents.length - 1));
    return [time, mean, sd, ...indents];
  });
  const [h0, h1, h2] = readings.slice(0, 3).map((r) => r[1]);
  const q = (h1 - h2) / (h0 - h1);
  const floor = h0 - (h0 - h1) / (1 - q);
  if (!(q > 0 && q < 1 && floor >= 0)) throw new Error("Invalid relaxation fit.");
  const predict = (x) => floor + (h0 - floor) * q ** (x / 250);
  const pairs = readings.slice(3).map(([x, observation]) => ({
    x,
    observation,
    prediction: method === "relax" ? predict(x) : h2,
  }));
  const result = compare(pairs, "Ageing time (h)", "Brinell hardness", "HBW");
  const mae = (f) => pairs.reduce((s, p) => s + Math.abs(f(p.x) - p.observation), 0) / pairs.length;
  const hold = mae(() => h2);
  const relaxation = mae(predict);
  result.tables.push(
    {
      title: "BAM measurements · means and within-plate spread (HBW)",
      columns: [
        "Time (h)",
        "Role",
        "Mean",
        "Sample SD",
        "Indent 1",
        "Indent 2",
        "Indent 3",
        "Indent 4",
        "Indent 5",
      ],
      rows: readings.map(([t, ...rest], i) => [t, i < 3 ? "Calibration" : "Test", ...rest]),
    },
    {
      title: "Three-point fit and constant benchmark",
      columns: [
        "Temperature (°C)",
        "Decay factor per 250 h",
        "Fitted floor (HBW)",
        "Relaxation MAE (HBW)",
        "500 h hold MAE (HBW)",
      ],
      rows: [[Number(temperature), q, floor, relaxation, hold]],
    },
  );
  const rank = relaxation < hold ? "lower than" : relaxation > hold ? "higher than" : "equal to";
  return {
    ...result,
    interpretation:
      "At " +
      temperature +
      " °C the selected forecast has " +
      (result.metrics.bias > 0 ? "positive" : result.metrics.bias < 0 ? "negative" : "zero") +
      " mean bias. Five indents describe one plate at each time.",
    conclusion:
      summarize(result.metrics, "HBW") +
      " The relaxation MAE is " +
      rank +
      " the 500 h hold MAE on this series. The effective decay does not identify a microscopic barrier.",
  };
}
