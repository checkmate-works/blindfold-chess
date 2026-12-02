/**
 * Trailing marks a player may leave off (or add) when typing a move from
 * memory: check `+`, mate `#`, and annotation glyphs `!` / `?`. They describe
 * the move rather than choose it, so `Qh5` and `Qh5+` are the same move.
 */
const TRAILING_MARKS_RE = /[+#!?]+$/u;

function stripTrailingMarks(san: string): string {
  return san.replace(TRAILING_MARKS_RE, "");
}

/**
 * Whether a move entered during recall is the game's move at that point.
 *
 * Typed input reaches the comparison as the player wrote it, while the game's
 * moves carry the check and mate marks a PGN records — so an exact comparison
 * would mark `Qh5` wrong against `Qh5+` although it names the same move.
 * Trailing marks are ignored on both sides; everything else must match
 * exactly (case included, since `b4` and `B4` are different moves).
 */
export function isRecallMoveMatch(entered: string, expected: string): boolean {
  return stripTrailingMarks(entered) === stripTrailingMarks(expected);
}
