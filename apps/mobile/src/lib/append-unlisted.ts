/**
 * `listed` with the items of `next` after it, leaving out those already
 * listed. A paged list read page by page can be sent an item twice: one
 * added at the top between two reads moves every later item a place down, so
 * the next page starts with the last item of this one. Two rows with one key
 * would also confuse React's list.
 */
export function appendUnlisted<T>(
  listed: readonly T[],
  next: readonly T[],
  keyOf: (item: T) => string,
): T[] {
  const seen = new Set(listed.map(keyOf));
  return [...listed, ...next.filter((item) => !seen.has(keyOf(item)))];
}
