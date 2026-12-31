import { difference, samples } from "../core/numeric.js";

export const version = "1.1.0";
export function run({ speed, area, capture, efficiency, cutIn, cutOut, auxiliary }) {
  if (cutIn >= cutOut) throw new RangeError("Cut-in speed must be below cut-out speed.");
  // Open-flow stationary reference rotor. Never apply a kite velocity multiplier.
  function balance(v, running = v >= cutIn && v < cutOut) {
    const flow = (0.5 * 1025 * area * v ** 3) / 1000;
    const shaft = running ? flow * capture : 0;
    const gross = shaft * (efficiency / 100);
    return { flow, shaft, gross, net: difference(gross, auxiliary), running };
  }
  const { flow, shaft, gross, net, running } = balance(speed);
  function point(v, running) {
    const sample = balance(v, running);
    return [v, sample.flow, sample.gross, sample.net];
  }
  const rows = samples(0, 5, 20, cutIn, speed, cutOut).map((v) => point(v));
  return {
    metrics: { flow, shaft, gross, net, daily: net * 24, loss: shaft - gross },
    interpretation:
      (running
        ? "Inside the assumed speed window. "
        : "Parked outside the assumed speed window. ") +
      (net > 0
        ? "Net generation is positive in this steady-flow case."
        : net < 0
          ? "Auxiliaries require a net energy import."
          : "No net generation."),
    chart: {
      title: "Power across the operating window",
      columns: ["Current (m/s)", "Available", "Gross", "Net"],
      unit: "kW",
      rows,
      // The limits immediately below each switch are for the graph only.
      // The sampled data use the actual state at the threshold.
      leftLimits: [point(cutIn, false), point(cutOut, true)],
    },
    tables: [
      {
        title: "Reference rotor at fixed area",
        columns: ["Speed (m/s)", "State", "Flow (kW)", "Net (kW)"],
        rows: [0, 1, 2, 3, 4, 5].map((v) => {
          const b = balance(v);
          return [v, b.running ? "Active" : "Parked", b.flow, b.net];
        }),
      },
    ],
  };
}
