// AURORA-LEO v1.1, equations 5–7. Rates in Mbps, power in W.
import { samples } from "../core/numeric.js";

export const version = "1.2.0";
const rates = [40, 35, 25, 15];

function policies({ capacity, penalty, failure, common, route }) {
  // Each nonempty subset is feasible. In split mode, links 1/3 share gateway A,
  // links 2/4 share B. No transfer of unused capacity between gateways.
  const best = [];
  for (let mask = 1; mask < 16; mask++) {
    const links = [];
    const load = [0, 0];
    rates.forEach((rate, i) => {
      if (mask & (1 << i)) {
        load[i % 2] += rate;
        links.push(i + 1);
      }
    });
    const k = links.length;
    const scheduled =
      route === "shared"
        ? Math.min(capacity, load[0] + load[1])
        : Math.min(capacity / 2, load[0]) + Math.min(capacity / 2, load[1]);
    if (best[k - 1]?.scheduled >= scheduled) continue;
    const power = 8 + 4 * k;
    const goodput = (scheduled * (100 - 2 * k)) / 100;
    const p = failure / 100;
    const outage = common + (100 - common) * p ** k;
    // Factor 1 − p^k so rare availability survives near a 100% outage.
    let success = (100 - failure) / 100;
    for (let i = 1; i < k; i++) success = (100 - failure) / 100 + p * success;
    best[k - 1] = {
      links: links.join(" + "),
      k,
      scheduled,
      power,
      goodput,
      outage,
      availability: (100 - common) * success,
      energy: power / goodput,
      usage: (100 * scheduled) / capacity,
      score: goodput - penalty * (power - 12),
    };
  }
  // Treat floating-point round-off at the analytic crossover as a tie.
  const selected = best.reduce((a, b) => (b.score > a.score + 1e-12 ? b : a));
  return { best, selected };
}

// One-second fluid balance. Prescribe the outage independently of p and q.
function queue(rate, duration) {
  const rows = [];
  let backlog = 0,
    delivered = 0,
    discarded = 0;
  for (let second = 1; second <= 8; second++) {
    const service = second >= 3 && second < 3 + duration ? 0 : rate;
    const available = backlog + 40;
    const sent = Math.min(available, service);
    const remaining = available - sent;
    backlog = Math.min(60, remaining);
    const dropped = remaining - backlog;
    delivered += sent;
    discarded += dropped;
    rows.push([second, service, sent, dropped, backlog]);
  }
  return { rows, delivered, discarded, backlog };
}

export function run(input) {
  const { best, selected: s } = policies(input);
  const rows = samples(10, 140, 1, input.capacity).map((capacity) => {
    const { best: fixed, selected } = policies({ ...input, capacity });
    return [capacity, fixed[0].goodput, fixed[3].goodput, selected.goodput];
  });
  const gain = s.goodput - best[0].goodput;
  const cases = [0, 1, 2, 3].map((seconds) => queue(s.goodput, seconds));
  const interrupted = cases[2];
  return {
    metrics: {
      links: s.k,
      goodput: s.goodput,
      power: s.power,
      energy: s.energy,
      usage: s.usage,
      scheduled: s.scheduled,
      availability: s.availability,
      gain,
      single: best[0].goodput,
      dual: best[1].goodput,
      triple: best[2].goodput,
      four: best[3].goodput,
      outage2: best[1].outage,
      outage4: best[3].outage,
      delivered: interrupted.delivered,
      discarded: interrupted.discarded,
      backlog: interrupted.backlog,
    },
    interpretation:
      (s.k === 1
        ? "The single link remains preferred or tied under this power penalty."
        : "Extra links improve the power-adjusted score under these assumptions.") +
      " Goodput is useful payload after overhead with all selected links up. " +
      (s.availability === 0
        ? "The outage model gives zero availability. This conditional rate cannot be delivered."
        : "Any-link availability does not predict the time-averaged delivery rate."),
    chart: {
      title: "Conditional goodput vs downstream capacity",
      columns: ["Capacity (Mbps)", "Single", "Four links", "Selected"],
      unit: "Mbps",
      rows,
    },
    tables: [
      {
        title: "Best route at each link count, before and after overhead",
        columns: [
          "Link IDs",
          "Goodput (Mbps)",
          "Usage (%)",
          "Power (W)",
          "µJ/bit",
          "Outage (%)",
          "Score (Mbps)",
          "Scheduled (Mbps)",
        ],
        rows: best.map((p) => [
          p.links,
          p.goodput,
          p.usage,
          p.power,
          p.energy,
          p.outage,
          p.score,
          p.scheduled,
        ]),
      },
      {
        title: "Simulated queue · 40 Mbit each second, forced outage in seconds 3 and 4",
        columns: [
          "Second",
          "Service limit (Mbit)",
          "Sent (Mbit)",
          "Dropped (Mbit)",
          "Queued (Mbit)",
        ],
        rows: interrupted.rows,
      },
      {
        title: "Prescribed outages over 8 s · independent of failure probabilities",
        columns: ["Outage (s)", "Sent (Mbit)", "Dropped (Mbit)", "Still queued (Mbit)"],
        rows: cases.map((c, duration) => [duration, c.delivered, c.discarded, c.backlog]),
      },
    ],
  };
}
