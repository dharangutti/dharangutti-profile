// The facility, test conductor and conversion module have separate boundaries.
import { difference, samples } from "../core/numeric.js";

export const version = "1.1.0";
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
  const saving = difference(reference, facility);
  const change = (100 * saving) / reference;
  const rows = samples(1, 3, 20, referencePue).map((ref) => {
    const energy = 1000 * ref * 24;
    return [ref, (100 * difference(energy, facility)) / energy];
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
      " under the equal-work assumption. The model does not verify service equivalence. " +
      "Allocating overhead to cooling leaves total energy unchanged.",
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
          [
            "Reference − scenario",
            (1000 - it) * 24,
            difference(reference - 24000, overhead),
            saving,
          ],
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
