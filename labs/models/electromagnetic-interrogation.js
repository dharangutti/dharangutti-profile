import { scan, scanLog } from "../core/adaptive-scan.js";

export const version = "1.0.0";
const energy = Array.from({ length: 129 }, (_, i) => 96 + i / 16);
// Smooth synthetic edge in dimensionless response. No elemental spectrum is fitted.
const edge = (e) => 0.1 + 0.7 / (1 + Math.exp((100 - e) / 0.14));

export function run({ shift, gain, correction, budget, method, sigma }) {
  const factor = 1 + gain / 100;
  const reference = (i) => edge(energy[i]);
  // Algebraically cancel the known exposure and background. This gives
  // exactly zero discrepancy for an aligned, perfectly corrected pair.
  const estimated = correction === "standard" ? factor : 1;
  const response = (i) => (factor / estimated) * edge(energy[i] + shift);
  const acquired = scan(energy, response, budget, method);
  const overlap = [...acquired.anchors].map(([i, b]) => {
    const a = reference(i);
    return [
      energy[i],
      a,
      b,
      Math.abs(a - b) / Math.hypot(sigma, sigma),
      20 + 10000 * factor * edge(energy[i] + shift),
    ];
  });
  const rows = acquired.predictions.map(([i, y]) => [energy[i], y, reference(i)]);
  const mae = rows.reduce((s, [, y, a]) => s + Math.abs(y - a), 0) / rows.length;
  const peak = Math.max(...overlap.map((r) => r[3]));
  const flagged = overlap.filter((r) => r[3] > 3).length;
  return {
    metrics: { mae, peak, flagged, acquired: overlap.length },
    chart: {
      title: "Synthetic overlap scan",
      unit: "ratio",
      columns: ["Photon energy (eV)", "Reconstructed B", "Simulated A"],
      rows,
    },
    tables: [
      scanLog(acquired, energy, "ratio"),
      {
        title: "Module agreement at acquired energies",
        columns: ["Energy (eV)", "A (ratio)", "B (ratio)", "Absolute Z", "B signal (counts)"],
        rows: overlap,
      },
    ],
    interpretation:
      "The chart scores reconstruction at 64 withheld energies. The discrepancy screen uses only the acquired pairs. A clean screen can still leave interpolation error.",
    conclusion:
      flagged +
      " of " +
      overlap.length +
      " simulated pairs exceed Z = 3. " +
      (flagged
        ? "Investigate alignment or gain before stitching."
        : "No sampled pair triggers the screen.") +
      " Mean absolute reconstruction error is " +
      Number(mae.toPrecision(6)) +
      ". This diagnostic cannot identify a physical feature.",
  };
}
