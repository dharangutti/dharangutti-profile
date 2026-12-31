import { compare, summarize } from "../core/comparison.js";
import { observations as calibration } from "../data/unh-rvat.js";
import { tests } from "../data/rvat-transfer.js";

export const version = "1.0.0";

export function run({ speed, predictor }) {
  const conditions = [],
    powers = [];
  // Both test plans assign run 0 to TSR 3.1 through run 30 at 0.1.
  const flux = 0.5 * 1000 * 1 * Number(speed) ** 3;
  const pairs = tests[speed]
    .slice()
    .reverse()
    .map(([run, tow, tsr, observation, uncertainty]) => {
      const [id, , baseRatio, cp, baseUncertainty] = calibration[run];
      if (id !== run) throw new Error("Unmatched rotor set point.");
      const x = (31 - run) / 10;
      const prediction = predictor === "curve" ? cp : 0.4;
      conditions.push([run, x, baseRatio, cp, baseUncertainty, tow, tsr, observation, uncertainty]);
      powers.push([x, flux * prediction, flux * observation]);
      return { x, prediction, observation, uncertainty };
    });
  const result = compare(pairs, "Planned tip speed ratio", "Shaft power coefficient", "ratio");
  result.tables.push(
    {
      title: "UNH-RVAT · measured conditions and reported expanded uncertainties",
      columns: [
        "Run",
        "Planned ratio",
        "Reference ratio",
        "Reference Cₚ",
        "Reference ±",
        "Test tow (m/s)",
        "Test ratio",
        "Test Cₚ",
        "Test ±",
      ],
      rows: conditions,
    },
    {
      title: "Nominal equivalent shaft power · derived from coefficients, not metered watts",
      columns: ["Planned ratio", "Predicted (W)", "From observed Cₚ (W)"],
      rows: powers,
    },
  );
  const direction =
    result.metrics.bias > 0
      ? "overpredicts"
      : result.metrics.bias < 0
        ? "underpredicts"
        : "has zero mean bias for";
  return {
    ...result,
    interpretation: `The ${predictor === "curve" ? "1.0 m/s lookup curve" : "constant 0.4 assumption"} ${direction} mean Cₚ at ${speed} m/s. Whiskers show reported test uncertainty where available.`,
    conclusion:
      summarize(result.metrics, "Cₚ units") +
      " The comparison concerns the UNH rotor only. It cannot establish collector amplification or net electricity.",
  };
}
