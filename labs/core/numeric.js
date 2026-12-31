// Collapse round-off in a difference of like quantities, never an absolute
// threshold. Small, genuine values near zero must keep their sign.
export function difference(a, b) {
  return Math.abs(a - b) <= 8 * Number.EPSILON * Math.max(Math.abs(a), Math.abs(b)) ? 0 : a - b;
}

// Preserve the paper's regular samples and include off-grid controls and limits.
export function samples(start, end, perUnit, ...extra) {
  const grid = Array.from(
    { length: (end - start) * perUnit + 1 },
    (_, i) => (start * perUnit + i) / perUnit,
  );
  return [...new Set([...grid, ...extra])].sort((a, b) => a - b);
}
