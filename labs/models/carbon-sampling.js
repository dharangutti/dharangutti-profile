import { spectra } from "../data/carbon.js";
import { scan, scanLog } from "../core/adaptive-scan.js";
import { compare, summarize } from "../core/comparison.js";

export const version = "1.0.0";

export function run({ sample, method, budget }) {
  const spectrum = spectra[sample];
  const energy = spectrum.map((p) => p[0]);
  function replay(policy) {
    const acquired = scan(energy, (i) => spectrum[i][1], Number(budget), policy);
    const pairs = acquired.predictions.map(([i, prediction]) => ({
      x: energy[i],
      prediction,
      observation: spectrum[i][1],
    }));
    const result = compare(pairs, "Photon energy (eV)", "I-zero normalized absorbance", "ratio");
    result.tables.push(scanLog(acquired, energy, "ratio"));
    return result;
  }
  const result = replay(method);
  const other = replay(method === "contrast" ? "width" : "contrast");
  const difference = result.metrics.mae - other.metrics.mae;
  const rank =
    difference < 0 ? "lower MAE than" : difference > 0 ? "higher MAE than" : "the same MAE as";
  const name = method === "contrast" ? "Contrast priority" : "Gap priority";
  return {
    ...result,
    interpretation:
      name +
      " uses " +
      result.tables[1].rows.length +
      " anchors. The other policy scores " +
      Number(other.metrics.mae.toPrecision(6)) +
      " MAE at the same budget on the same withheld energies.",
    conclusion:
      summarize(result.metrics, "absorbance units") +
      " " +
      name +
      " gives " +
      rank +
      " the alternative on this scan. A single spectrum cannot establish cross-instrument agreement.",
  };
}
