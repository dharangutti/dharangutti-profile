export const version = "1.0.0";
export function run({ speed, area, capture, efficiency, cutIn, cutOut, auxiliary }) {
  if (cutIn >= cutOut) throw new RangeError("Cut-in speed must be below cut-out speed.");
  // Open-flow stationary reference rotor. Never apply a kite velocity multiplier.
  function balance(v) {
    const flow = (0.5 * 1025 * area * v ** 3) / 1000;
    const running = v >= cutIn && v < cutOut;
    const shaft = running ? flow * capture : 0;
    const gross = (shaft * efficiency) / 100;
    return { flow, shaft, gross, net: gross - auxiliary, running };
  }
  const { flow, shaft, gross, net, running } = balance(speed);
  const rows = Array.from({ length: 101 }, (_, i) => {
    const v = i / 20;
    const sample = balance(v);
    return [v, sample.flow, sample.gross, sample.net];
  });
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
