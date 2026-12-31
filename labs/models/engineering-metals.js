export const version = "1.0.0";
const kB = 8.617333262145e-5; // eV/K
const lifetime = (barrier, kelvin) => 1e-12 * Math.exp(barrier / (kB * kelvin));

export function run({ barrier, hot, duration, timing }) {
  const cool = [300, 1000 - duration];
  const pulse = [hot, duration];
  const stages = timing === "early" ? [pulse, cool] : [cool, pulse];
  const tau = lifetime(barrier, 300);
  const control = 100 * Math.exp(-3600000 / tau);
  const rows = [[0, 100, 100, 90]];
  const log = [];
  let elapsed = 0;
  let hazard = 0;
  for (const [temperature, hours] of stages) {
    if (hours === 0) continue;
    const start = elapsed;
    const previous = hazard;
    const seconds = lifetime(barrier, temperature);
    // Exact exponential update. Include every change of temperature on the plot.
    // Resolve rapid losses as well as long exposures in the accessible sweep table.
    const times = new Set(Array.from({ length: 50 }, (_, i) => (hours * (i + 1)) / 50));
    for (const lifetimeSeconds of [seconds, tau]) {
      for (const multiplier of [0.01, 0.1, 0.5, 1, 2, 5, 10, 20]) {
        const t = (lifetimeSeconds * multiplier) / 3600;
        if (t < hours && start + t > start && start + t < start + hours) times.add(t);
      }
    }
    for (const t of [...times].sort((a, b) => a - b)) {
      elapsed = start + t;
      hazard = previous + (3600 * t) / seconds;
      if (elapsed === rows.at(-1)[0]) continue;
      rows.push([elapsed, 100 * Math.exp(-hazard), 100 * Math.exp((-3600 * elapsed) / tau), 90]);
    }
    log.push([start, elapsed, temperature, seconds, hazard, rows.at(-1)[1]]);
  }
  const survival = rows.at(-1)[1];
  const percent = (n) => (n === 0 ? "below numerical range" : Number(n.toPrecision(6)) + "%");
  return {
    metrics: { survival, control, tau, hazard },
    chart: {
      title: "Simulated state survival",
      columns: ["Exposure (h)", "Schedule", "Constant 300 K", "Target"],
      unit: "%",
      rows,
    },
    tables: [
      {
        title: "Thermal history and cumulative exposure",
        columns: [
          "From (h)",
          "To (h)",
          "Temperature (K)",
          "Mean lifetime (s)",
          "Hazard integral",
          "Survival (%)",
        ],
        rows: log,
      },
    ],
    interpretation:
      log.length === 2 && hot > 300
        ? "Both stages contribute to cumulative exposure. Reversing them preserves the endpoint in this memoryless model."
        : "The active exposure is isothermal at " +
          log[0][2] +
          " K. The stage table shows its lifetime and cumulative hazard.",
    conclusion:
      "After 1,000 h the simulated survival is " +
      percent(survival) +
      " and " +
      (survival >= 90 ? "meets" : "falls short of") +
      " the 90% target. The constant 300 K control gives " +
      percent(control) +
      " survival. This is a hypothetical state, not a measured metal property.",
  };
}
