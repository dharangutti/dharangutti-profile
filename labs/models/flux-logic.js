// F is an abstract unit. Each threshold decision regenerates a canonical 0 or 1.
import { samples } from "../core/numeric.js";

export const version = "1.2.0";
const not = (a) => 1 - a;

// The inputs are decimal quantities. Use the shortest decimal form of
// each parsed value so 3.7 + 0.3 is exactly 4, but a larger drift still trips.
// Keep ticks internal. The interface and saved records use ordinary numbers.
function decimal(value) {
  const [mantissa, exponent = 0] = String(value).split("e");
  const [whole, fraction = ""] = mantissa.split(".");
  return { digits: BigInt(whole + fraction), places: fraction.length - Number(exponent) };
}

function evaluate({ andSwitch, orSwitch, fault }, drift) {
  const and = (a, b) => Number(drift <= andSwitch[a + b]);
  const or = (a, b) => Number(drift <= orSwitch[a + b]);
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
  const places = Math.max(
    3,
    ...[input.andThreshold, input.orThreshold, input.drift].map((v) => decimal(v).places),
  );
  const ticks = (value) => {
    const { digits, places: scale } = decimal(value);
    return digits * 10n ** BigInt(places - scale);
  };
  const unit = ticks(1);
  const switches = (threshold) => [2n, 3n, 4n].map((level) => level * unit - ticks(threshold));
  const circuit = {
    andSwitch: switches(input.andThreshold),
    orSwitch: switches(input.orThreshold),
    fault: input.fault,
  };
  const drift = ticks(input.drift);
  const { gateErrors, failed, gates, adder } = evaluate(circuit, drift);
  const crossings = [...circuit.andSwitch, ...circuit.orSwitch].filter(
    (d) => d >= -unit && d <= unit,
  );
  function decisions(points) {
    return [...new Set(points)]
      .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
      .map((d) => {
        const result = evaluate(circuit, d);
        return [Number(d + "e-" + places), result.failed, result.gateErrors];
      });
  }
  const rows = decisions([...samples(-1, 1, 20).map(ticks), drift, ...crossings]);
  // Decisions are constant on (previous crossing, crossing]. Testing the
  // lower bound and every right endpoint covers every state in the interval.
  const radius = unit / 8n;
  const low = drift - radius < -unit ? -unit : drift - radius;
  const high = drift + radius > unit ? unit : drift + radius;
  const cases = decisions([low, ...crossings.filter((d) => d > low && d < high), high]);
  return {
    metrics: {
      passed: 8 - failed,
      failed,
      gateErrors,
      worstAdder: Math.max(...cases.map((row) => row[1])),
      worstGates: Math.max(...cases.map((row) => row[2])),
    },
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
      {
        title: "Bounded drift ±0.125 F · lower limit and each interval’s right endpoint",
        columns: ["Drift (F)", "Adder errors of 8", "Gate errors of 24"],
        rows: cases,
      },
    ],
  };
}
