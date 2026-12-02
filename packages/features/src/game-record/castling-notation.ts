/**
 * Castling as a player may type it: `O-O` / `O-O-O` with the letter O, the
 * digit 0 (`0-0`, common in print and on keyboards without an easy capital
 * O), or the lower-case letter, in any mix. chess.js plays `0-0` as `O-O`
 * when castling is legal, so these spellings only reach a rejected-move log
 * when castling was not allowed — exactly the attempts worth keeping.
 */
const CASTLING_NOTATION_RE = /^[O0]-[O0](-[O0])?$/i;

export type CastlingSide = "kingside" | "queenside";

/**
 * Which side a castling text names, or null when the text is not castling.
 * Expects check / mate marks already stripped.
 *
 * The one rule for what counts as castling notation in a recorded attempt,
 * shared by every reader of `MoveOperationLog.invalidAttempts` so that
 * an attempt one reader marks on the board is not dropped by another.
 */
export function castlingSideOf(text: string): CastlingSide | null {
  const match = CASTLING_NOTATION_RE.exec(text);
  if (!match) return null;
  return match[1] ? "queenside" : "kingside";
}
