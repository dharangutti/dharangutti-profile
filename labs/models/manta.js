import { difference, samples } from "../core/numeric.js";

export const version = "1.1.0";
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
  const lithium = feed * (recovery / 100);
  const carbonate = lithium * 5.32;
  const pump = (pressure * flow * hours) / ((3600 * pumpEfficiency) / 100);
  const cleanup = 12 * 80 + 24 * 10 + 80;
  const extra = pump + 60 + 40 + 100 + 50;
  const total = cleanup + extra;
  const addedCost = extra * tariff;
  const revenue = (r) => feed * (r / 100) * 5.32 * price;
  const sales = revenue(recovery);
  const maximum = revenue(100);
  const threshold =
    maximum === 0 ? null : difference(addedCost, maximum) === 0 ? 100 : (100 * addedCost) / maximum;
  const margin = difference(sales, addedCost);
  const fee = total * tariff + 3000 + 1000 - sales;
  // Independent towing stress case. The daily budget has both panels stowed.
  const drag = (0.5 * 1025 * 1 * 2 * speed ** 2) / 1000;
  const rows = samples(0, 100, 1, recovery).map((r) => {
    const gross = revenue(r);
    return [r, gross, addedCost, difference(gross, addedCost)];
  });
  let outcome;
  if (threshold === null && addedCost === 0)
    outcome = "Both potential sales and energy cost are zero. No unique threshold exists.";
  else if (threshold === null)
    outcome = "No recovery can cover the added energy cost at zero potential sales.";
  else if (threshold > 100) outcome = "Even full recovery cannot cover incremental energy.";
  else if (margin === 0) outcome = "Sales equal the added energy cost within numerical precision.";
  else if (margin < 0) outcome = "Sales fall short of the additional energy cost.";
  else outcome = "Sales cover the additional energy cost.";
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
      outcome +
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
        columns: ["Scope", "Energy (kWh/day)", "Energy cost (USD/day)"],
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
