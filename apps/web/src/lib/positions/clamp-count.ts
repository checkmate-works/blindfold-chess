/**
 * Turns a client-reported count into a whole number in `[0, max]`. JSON cannot
 * carry NaN or Infinity, but a non-finite value is treated as 0 anyway so the
 * clamp never depends on the transport.
 *
 * The ceiling is the caller's: each count means something different (moves of
 * a solution, pieces on a board, penalties), so each result module keeps its
 * own named maximum and passes it in.
 */
export function clampCount(value: number, max: number): number {
  const finite = Number.isFinite(value) ? value : 0;
  return Math.min(max, Math.max(0, Math.round(finite)));
}
