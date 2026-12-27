/**
 * The height a screen's body is known to have, from the heights its layout
 * reports: the largest one that leaves room for the bars above the body.
 *
 * The largest, because on Android the system keyboard takes its height out
 * of the window: a board sized from the room must not shrink when a field is
 * tapped.
 *
 * Not one larger than `ceiling` (the window less the status bar and the
 * lowest a header can be): the first layout of a screen pushed on the native
 * stack comes before its header is taken off, and reports the whole window
 * (874 of 758 on an iPhone 18 Pro). Kept as the largest, it would hide every
 * true height after it.
 */
export function settleBodyHeight(
  known: number | null,
  reported: number,
  ceiling: number,
): number | null {
  if (reported > ceiling) return known;
  return known === null ? reported : Math.max(known, reported);
}
