// AURORA-LEO v1.1, equations 5–7. Rates in Mbps, power in W.
export const version = "1.0.0";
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
    const outage = common + (100 - common) * (failure / 100) ** k;
    best[k - 1] = {
      links: links.join(" + "),
      k,
      scheduled,
      power,
      goodput,
      outage,
      energy: power / goodput,
      usage: (100 * scheduled) / capacity,
      score: goodput - penalty * (power - 12),
    };
  }
  // Treat floating-point round-off at the analytic crossover as a tie.
  const selected = best.reduce((a, b) => (b.score > a.score + 1e-12 ? b : a));
  return { best, selected };
}

export function run(input) {
  const { best, selected: s } = policies(input);
  const rows = Array.from({ length: 131 }, (_, i) => {
    const { best: fixed, selected } = policies({ ...input, capacity: i + 10 });
    return [10 + i, fixed[0].goodput, fixed[3].goodput, selected.goodput];
  });
  const gain = s.goodput - best[0].goodput;
  return {
    metrics: {
      links: s.k,
      goodput: s.goodput,
      power: s.power,
      energy: s.energy,
      usage: s.usage,
      availability: 100 - s.outage,
      gain,
      single: best[0].goodput,
      dual: best[1].goodput,
      triple: best[2].goodput,
      four: best[3].goodput,
      outage2: best[1].outage,
      outage4: best[3].outage,
    },
    interpretation:
      (s.k === 1
        ? "The single link remains preferred or tied under this power penalty."
        : "Extra links improve the power-adjusted score under these assumptions.") +
      " Availability is a separate any-branch calculation. It does not predict sustained goodput during outages.",
    chart: {
      title: "Downstream capacity sweep",
      columns: ["Capacity (Mbps)", "Single", "Four links", "Selected"],
      unit: "Mbps",
      rows,
    },
    tables: [
      {
        title: "Best route at each link count",
        columns: [
          "Links",
          "Goodput (Mbps)",
          "Usage (%)",
          "Power (W)",
          "µJ/bit",
          "Outage (%)",
          "Score (Mbps)",
        ],
        rows: best.map((p) => [p.links, p.goodput, p.usage, p.power, p.energy, p.outage, p.score]),
      },
    ],
  };
}
