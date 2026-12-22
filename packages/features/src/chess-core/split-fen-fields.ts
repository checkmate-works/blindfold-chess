/**
 * The whitespace-separated fields of a FEN, in order. Every reader of a FEN's
 * fields goes through here.
 *
 * Both ends are trimmed and a run of whitespace counts as one separator,
 * because many FENs are typed or pasted. Splitting on a single space instead
 * turns a doubled space into an empty field, so every later field shifts by
 * one: the side to move is read as empty, and the castling rights as the side.
 * A FEN written by chess.js has single spaces, so it splits the same way
 * under either rule.
 *
 * An empty or whitespace-only FEN gives one empty field, never an empty list.
 */
export function splitFenFields(fen: string): string[] {
  return fen.trim().split(/\s+/);
}
