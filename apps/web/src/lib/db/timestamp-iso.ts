/**
 * A timestamp column as an ISO string, whichever way it arrived. The driver
 * hands back a `Date`, while the same value read from the Data Cache has been
 * through JSON and is already a string; a cached read converts before it
 * stores, so that a hit and a miss have the same type.
 */
export function timestampToIso(value: Date | string | null): string | null {
  return value instanceof Date ? value.toISOString() : value;
}
