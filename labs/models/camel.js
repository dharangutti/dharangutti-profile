// The facility, test conductor and conversion module have separate boundaries.
export const version = "1.0.0";
export function run({
  referencePue,
  it,
  pue,
  coolingShare,
  load,
  voltage,
  resistance,
  efficiency,
}) {
  const reference = 1000 * referencePue * 24;
  const facility = it * pue * 24;
  const overhead = it * (pue - 1) * 24;
  const cooling = (overhead * coolingShare) / 100;
  const current = load / voltage;
  const loss = (current ** 2 * resistance) / 1000;
  const electric = (12.2 * efficiency) / 100;
  const residual = 12.2 - electric;
  const change = (100 * (reference - facility)) / reference;
  const rows = Array.from({ length: 41 }, (_, i) => {
    const ref = 1 + i / 20;
    return [ref, 100 * (1 - (it * pue) / (1000 * ref))];
  });
  return {
    metrics: {
      reference,
      facility,
      change,
      overhead,
      cooling,
      current,
      loss,
      supply: load + loss,
      electric,
      residual,
      target: (12 * 10 * 24) / 1000,
    },
    interpretation:
      (change > 0
        ? "Facility electricity falls"
        : change < 0
          ? "Facility electricity rises"
          : "Facility electricity is unchanged") +
      " at assumed equal work. The assigned cooling share partitions overhead. It cannot establish a cooling improvement.",
    chart: {
      title: "Electricity reduction vs reference PUE",
      columns: ["Reference PUE", "Reduction"],
      unit: "%",
      rows,
    },
    tables: [
      {
        title: "Facility balance over 24 hours",
        columns: ["Case", "IT (kWh)", "Overhead (kWh)", "Total (kWh)"],
        rows: [
          ["Reference", 24000, reference - 24000, reference],
          ["Scenario", it * 24, overhead, facility],
        ],
      },
      {
        title: "One kilogram of illustrative feedstock",
        columns: ["Case", "Efficiency (%)", "Net DC (kWh)", "Remaining energy (kWh)"],
        rows: [
          ["Combustion assumption", 35],
          ["SOFC context", 60],
          ["Scenario", efficiency],
        ].map(([label, e]) => {
          const output = (12.2 * e) / 100;
          return [label, e, output, 12.2 - output];
        }),
      },
    ],
  };
}
