// Original zero-based odd indices are strictly for scoring. Only call read()
// when the instrument would acquire a point. Interpolate on energy, not row number.
export function scan(energy, read, budget, method) {
  const last = energy.length - 1;
  if (
    last < 8 ||
    last % 2 ||
    energy.some((x, i) => !Number.isFinite(x) || (i && x <= energy[i - 1]))
  )
    throw new Error("Expected increasing energies and a final even index.");
  const anchors = new Map();
  const acquire = (i) => anchors.set(i, read(i));
  for (let i = 0; i < last; i += 8) acquire(i);
  acquire(last);
  const initial = anchors.size;
  const ordered = () => [...anchors.keys()].sort((a, b) => a - b);
  for (let n = 0; n < budget; n++) {
    const indices = ordered();
    let best = -1,
      next;
    for (let j = 1; j < indices.length; j++) {
      const a = indices[j - 1],
        b = indices[j];
      if (b - a < 4) continue;
      const score =
        method === "contrast" ? Math.abs(anchors.get(b) - anchors.get(a)) : energy[b] - energy[a];
      // Stabilize numerical ties, favoring the first interval in energy order.
      const rank = Math.round(score * 1e10);
      if (rank > best) {
        best = rank;
        next = a + 2 * Math.floor((b - a) / 4);
      }
    }
    if (next === undefined) throw new Error("Scan budget exceeds available anchors.");
    acquire(next);
  }
  const indices = ordered(),
    predictions = [];
  for (let j = 1; j < indices.length; j++) {
    const a = indices[j - 1],
      b = indices[j];
    for (let i = a + 1; i < b; i += 2) {
      const f = (energy[i] - energy[a]) / (energy[b] - energy[a]);
      predictions.push([i, anchors.get(a) + f * (anchors.get(b) - anchors.get(a))]);
    }
  }
  return { initial, anchors, predictions };
}

export function scanLog({ anchors, initial }, energy, unit) {
  return {
    title: "Acquisition order and selected anchors",
    columns: ["Step", "Stage", "Index", "Energy (eV)", "Response (" + unit + ")"],
    rows: [...anchors].map(([i, y], n) => [
      n + 1,
      n < initial ? "Initial" : "Refinement",
      i,
      energy[i],
      y,
    ]),
  };
}
