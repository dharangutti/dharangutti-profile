export const version = "1.0.0";
export function run({
  concentration,
  flow,
  hours,
  pressure,
  pumpEfficiency,
  recovery,
  price,
  tariff,
  speed,
}) {
  const feed = (concentration * flow * hours) / 1000;
  const lithium = (feed * recovery) / 100;
  const carbonate = lithium * 5.32;
  const pump = (pressure * flow * hours) / ((3600 * pumpEfficiency) / 100);
  const cleanup = 12 * 80 + 24 * 10 + 80;
  const extra = pump + 60 + 40 + 100 + 50;
  const total = cleanup + extra;
  const addedCost = extra * tariff;
  const sales = carbonate * price;
  const maximum = feed * 5.32 * price;
  const threshold = maximum > 0 ? (100 * addedCost) / maximum : null;
  const margin = sales - addedCost;
  const fee = total * tariff + 3000 + 1000 - sales;
  // Independent towing stress case. The daily budget has both panels stowed.
  const drag = (0.5 * 1025 * 1 * 2 * speed ** 2) / 1000;
  const rows = Array.from({ length: 101 }, (_, r) => [
    r,
    (maximum * r) / 100,
    addedCost,
    (maximum * r) / 100 - addedCost,
  ]);
  return {
    metrics: {
      lithium,
      pump,
      margin,
      feed,
      carbonate,
      cleanup,
      total,
      addedCost,
      sales,
      threshold,
      fee,
      drag,
      towing: 2 * drag * speed,
    },
    interpretation:
      (threshold === null
        ? "The recovery threshold is undefined at zero potential sales."
        : threshold > 100
          ? "Even full recovery cannot cover incremental energy."
          : margin < 0
            ? "Sales fall short of the additional energy cost."
            : "Sales cover the additional energy cost.") +
      " Commercial feasibility remains inconclusive. No debris capture rate or ecological safety is inferred.",
    chart: {
      title: "Recovery and incremental energy cost",
      columns: ["Recovery (%)", "Sales", "Added energy", "Balance"],
      unit: "USD/day",
      rows,
    },
    tables: [
      {
        title: "Daily energy with external panels stowed",
        columns: ["Mode", "Energy (kWh)", "Energy cost (USD)"],
        rows: [
          ["Cleanup only", cleanup],
          ["Pump alone", pump],
          ["All added loads", extra],
          ["Whole vessel", total],
        ].map(([name, kwh]) => [name, kwh, kwh * tariff]),
      },
    ],
  };
}
