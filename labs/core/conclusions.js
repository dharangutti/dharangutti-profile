// Interpret only a successfully calculated run. Decisions use unrounded values.
// Round text separately from the numeric results included in every record.
const number = (value) => String(Number(value.toPrecision(7)));

function interval(low, high) {
  if (low < 0 && high > 0) return "The bounded cases include both gains and losses.";
  if (low === 0 && high === 0) return "All bounded cases break even.";
  if (low === 0 || high === 0) return "The bounded cases reach break-even.";
  return low > 0 ? "The bounded cases remain positive." : "The bounded cases remain negative.";
}

function satellite(m) {
  const order = m.dual > m.four ? "exceeds" : m.dual < m.four ? "falls below" : "equals";
  // Near the crossover, a seven-digit rendering can hide the entire gap.
  const rate = m.dual !== m.four && number(m.dual) === number(m.four) ? String : number;
  const availability =
    m.availability === 0
      ? "The probability model rules out delivery."
      : "These rates require all selected links to work.";
  return `Two-link goodput (${rate(m.dual)} Mbps) ${order} four-link goodput (${rate(m.four)} Mbps). ${availability} The separate two-second interruption drops ${number(m.discarded)} Mbit.`;
}

function circuit(m) {
  const gates = m.gateErrors
    ? `${m.gateErrors} of 24 gate outputs fail.`
    : "All 24 gate outputs match.";
  const sums = m.failed ? `${m.failed} of 8 additions fail.` : "All eight additions match.";
  return `${gates} ${sums} Across the drift interval, the worst counts are ${m.worstGates} gate errors and ${m.worstAdder} incorrect additions. This tests abstract logic only.`;
}

function facility(m) {
  const change =
    m.change === 0
      ? "is unchanged"
      : `${m.change > 0 ? "falls" : "rises"} by ${number(Math.abs(m.change))}%`;
  return `Under assumed equal work, facility electricity ${change}. ${interval(m.minSaving, m.maxSaving)} Equal energy per unit requires ${number(m.workParity)}% of the reference work at comparable quality.`;
}

function rotor(m, inputs) {
  const state =
    inputs.speed >= inputs.cutIn && inputs.speed < inputs.cutOut
      ? "Inside the window"
      : "Outside the window";
  const net =
    m.net === 0
      ? "steady net power is zero"
      : `the steady case ${m.net > 0 ? "generates" : "imports"} ${number(Math.abs(m.net))} kW net`;
  return `${state}, ${net}. Six-hour net energy is ${number(m.energy)} kWh with delayed restart and ${number(m.control)} kWh without delay. The external rotor comparison cannot establish site yield.`;
}

function vessel(m) {
  const margin =
    m.margin === 0
      ? "Sales balance added energy cost"
      : `Sales ${m.margin > 0 ? "exceed" : "fall short of"} added energy cost by ${number(Math.abs(m.margin))} USD/day`;
  const threshold =
    m.threshold === null
      ? m.addedCost === 0
        ? "There is no unique threshold."
        : "Zero potential sales cannot cover that cost."
      : m.threshold > 100
        ? "Even full recovery is insufficient."
        : `Break-even recovery is ${number(m.threshold)}%.`;
  return `${margin}. ${threshold} ${interval(m.minMargin, m.maxMargin)} Commercial feasibility remains unresolved.`;
}

const rules = {
  "aurora-leo": satellite,
  "flux-logic": circuit,
  camel: facility,
  "ocean-energy": rotor,
  manta: vessel,
};

export function conclusion(study, run) {
  if (study.labId || study.modelConclusion) return run.result.conclusion;
  return rules[study.id](run.result.metrics, run.inputs);
}
