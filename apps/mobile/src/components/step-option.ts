/**
 * The option one step from `value` in `options`, or null at either end.
 *
 * A `value` that is not among the options (a stored setting from an older
 * version whose list has since changed) steps from where it would sit in
 * the list: from the nearest option below it going up, and the nearest
 * above it going down, so the first press always lands on a listed option
 * on the side the player asked for. This needs the options in ascending
 * order, which is how every stepped setting lists them.
 */
export function stepOption<T extends number>(
  options: readonly T[],
  value: number,
  direction: 1 | -1,
): T | null {
  const index = options.findIndex((option) => option === value);
  if (index !== -1) return options[index + direction] ?? null;
  const next =
    direction === 1
      ? options.find((option) => option > value)
      : options.findLast((option) => option < value);
  return next ?? null;
}
