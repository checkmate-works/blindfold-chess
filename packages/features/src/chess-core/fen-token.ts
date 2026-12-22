/**
 * Longest token read as a FEN. A FEN is under 100 characters, so its token is
 * under 140; anything past this bound is not one.
 */
const MAX_FEN_TOKEN_LENGTH = 256;

/**
 * Encode a single FEN to a URL-safe Base64 (Base64URL) token: `+/` become
 * `-_` and the `=` padding is stripped, so the result is safe to drop into a
 * URL path segment without percent-encoding. FENs are ASCII, so `btoa` is
 * safe (no UTF-8 handling needed).
 *
 * Used by the web's "custom" instant-problem route
 * (`/practice/position-memory/custom/<token>`), which encodes the whole
 * problem in the URL instead of persisting a `positions` row. The guides link
 * to that route, so the app reads the same tokens.
 */
export function encodeFenToBase64Url(fen: string): string {
  return btoa(fen).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Decode a Base64URL token produced by {@link encodeFenToBase64Url} back into
 * a FEN string. Returns null when the token is not valid Base64URL. The caller
 * is still responsible for structural FEN validation.
 */
export function decodeFenFromBase64Url(token: string): string | null {
  if (token.length > MAX_FEN_TOKEN_LENGTH) return null;
  if (!/^[A-Za-z0-9_-]+$/.test(token)) return null;
  try {
    const base64 = token.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64 + "=".repeat((4 - (base64.length % 4)) % 4);
    const decoded = atob(padded);
    return decoded.length > 0 ? decoded : null;
  } catch {
    return null;
  }
}
