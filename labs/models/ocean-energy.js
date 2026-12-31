import { difference, samples } from "../core/numeric.js";
import { observations } from "../data/unh-rvat.js";

export const version = "1.2.0";
// Compare the active shaft coefficient alone, before site-specific limits
// and electrical losses. Every tow run receives the same weight.
function compare(capture) {
  let signed = 0,
    absolute = 0,
    squared = 0;
  const rows = observations.map(([run, tow, tsr, cp, uncertainty]) => {
    const error = capture - cp;
    signed += error;
    absolute += Math.abs(error);
    squared += error ** 2;
    return [run, tow, tsr, cp, uncertainty, capture, error];
  });
  const n = rows.length;
  return { rows, bias: signed / n, mae: absolute / n, rmse: Math.sqrt(squared / n) };
}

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
  const comparison = compare(capture);
  // One-hour bins. Each trip inhibits generation for the next bin too.
  let locked = false,
    energy = 0,
    control = 0;
  const history = [speed, speed / 2, cutOut, speed, speed, 0].map((v, i) => {
    const instant = balance(v);
    const active = instant.running && !locked;
    const state = v >= cutOut ? "Trip" : locked ? "Restart delay" : active ? "Active" : "Parked";
    const actual = balance(v, active);
    locked = v >= cutOut;
    control += instant.net;
    energy += actual.net;
    return [i + 1, v, state, instant.net, actual.net, energy];
  });
  return {
    metrics: {
      flow,
      shaft,
      gross,
      net,
      daily: net * 24,
      loss: shaft - gross,
      energy,
      control,
      bias: comparison.bias,
      mae: comparison.mae,
      rmse: comparison.rmse,
    },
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
      {
        title: "Simulated trip and restart · one-hour steps",
        columns: [
          "Hour",
          "Current (m/s)",
          "State",
          "No delay (kW)",
          "With delay (kW)",
          "Cumulative with delay (kWh)",
        ],
        rows: history,
      },
      {
        title: "UNH-RVAT · constant active shaft coefficient vs a different rotor",
        columns: ["Tow runs", "Mean signed error", "Mean absolute error", "Root mean square error"],
        rows: [[comparison.rows.length, comparison.bias, comparison.mae, comparison.rmse]],
      },
      {
        title: "UNH-RVAT tow tank · observed and predicted Cₚ (dimensionless)",
        columns: [
          "Run",
          "Mean tow (m/s)",
          "Tip speed ratio",
          "Observed Cₚ",
          "Reported expanded uncertainty",
          "Predicted Cₚ",
          "Predicted − observed",
        ],
        rows: comparison.rows,
      },
    ],
  };
}
