// F is an abstract unit. Each threshold decision regenerates a canonical 0 or 1.
import { samples } from "../core/numeric.js";

export const version = "1.1.0";
const not = (a) => 1 - a;

function evaluate({ andThreshold, orThreshold, fault }, drift) {
  const and = (a, b) => Number(2 + a + b >= andThreshold + drift);
  const or = (a, b) => Number(2 + a + b >= orThreshold + drift);
  const xor = (a, b) => and(or(a, b), not(and(a, b)));
  const gates = [],
    adder = [];
  let gateErrors = 0,
    failed = 0;
  for (const a of [0, 1])
    for (const b of [0, 1]) {
      const results = [
        and(a, b),
        not(and(a, b)),
        or(a, b),
        not(or(a, b)),
        xor(a, b),
        not(xor(a, b)),
      ];
      const truth = [a & b, 1 - (a & b), a | b, 1 - (a | b), a ^ b, 1 - (a ^ b)];
      const errors = results.filter((bit, i) => bit !== truth[i]).length;
      gateErrors += errors;
      gates.push([a, b, ...results, errors]);
      for (const carry of [0, 1]) {
        const intermediate = xor(a, b);
        const propagated = fault === "flip" ? not(intermediate) : intermediate;
        const sum = xor(propagated, carry);
        const out = or(or(and(a, b), and(a, carry)), and(b, carry));
        const expected = a + b + carry;
        const correct = sum + 2 * out === expected;
        if (!correct) failed++;
        adder.push([
          a,
          b,
          carry,
          intermediate,
          propagated,
          sum,
          out,
          expected,
          correct ? "Match" : "Mismatch",
        ]);
      }
    }
  return { gateErrors, failed, gates, adder };
}

export function run(input) {
  const { gateErrors, failed, gates, adder } = evaluate(input, input.drift);
  // A decision changes immediately after the threshold crosses 2F, 3F or 4F.
  const crossings = [input.andThreshold, input.orThreshold]
    .flatMap((t) => [2 - t, 3 - t, 4 - t])
    .filter((d) => d >= -1 && d <= 1);
  const rows = samples(-1, 1, 20, input.drift, ...crossings).map((offset) => {
    const result = evaluate(input, offset);
    return [offset, result.failed, result.gateErrors];
  });
  return {
    metrics: { passed: 8 - failed, failed, gateErrors },
    interpretation:
      failed || gateErrors
        ? "The configured circuit violates at least one Boolean reference. Inspect the mismatches below."
        : "All tested outputs agree with Boolean arithmetic. Magnetic feasibility remains unknown.",
    chart: {
      title: "Sensitivity to threshold drift",
      columns: ["Drift (F)", "Adder errors", "Gate errors"],
      unit: "count",
      stepAfter: true,
      rows,
    },
    tables: [
      {
        title: "Regenerated gate outputs",
        columns: ["A", "B", "AND", "NAND", "OR", "NOR", "XOR", "XNOR", "Errors"],
        rows: gates,
      },
      {
        title: "Full adder propagation",
        columns: [
          "A",
          "B",
          "Carry in",
          "XOR",
          "After fault",
          "Sum",
          "Carry out",
          "Expected total",
          "Check",
        ],
        rows: adder,
      },
    ],
  };
}
