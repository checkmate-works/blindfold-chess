import { validateFen } from '@blindfold-chess/features/chess-core';

/**
 * Read a `fen` search param into a starting position the chess engine is
 * guaranteed to accept, or `undefined` when it cannot be one.
 *
 * Every page that takes `?fen=` feeds it to chess.js during render, and
 * chess.js throws on a FEN it rejects, so an unchecked param turns one bad
 * link into an error page. Callers treat `undefined` as "no custom start"
 * and fall back to the standard initial position, the same way the play page
 * already ignores an unknown `color` or a malformed `gamePrefs`.
 *
 * A FEN whose spaces arrived as literal `+` is repaired rather than dropped.
 * That shape comes from a link whose author form-encoded the spaces and then
 * percent-encoded the `+` as `%2B`, so `URLSearchParams` hands back `+`
 * instead of a space. The repair is safe because `+` is not in the FEN
 * alphabet: no valid FEN contains one, so swapping it for a space can only
 * turn an invalid string into a valid one, never change the meaning of a
 * valid FEN. The repaired string is still validated before it is returned.
 */
export function parseFenUrlParam(raw: string | null | undefined): string | undefined {
  if (!raw) return undefined;
  if (validateFen(raw)) return raw;

  if (raw.includes('+')) {
    const repaired = raw.replaceAll('+', ' ');
    if (validateFen(repaired)) return repaired;
  }

  return undefined;
}
