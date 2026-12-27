/**
 * The page that starts a game against the AI from `fen`, without the locale:
 * for `IntlLink` and the links that add the locale themselves.
 *
 * The FEN is plainly percent-encoded, which is what the page's `?fen=` reads
 * (`parseFenUrlParam`), not the Base64URL token of the position-memory URLs.
 */
export function positionGameHref(fen: string): string {
  return `/games/new/position?fen=${encodeURIComponent(fen)}`;
}
