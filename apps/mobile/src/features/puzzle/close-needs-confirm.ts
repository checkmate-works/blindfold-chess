/**
 * Whether the × of a puzzle session asks before leaving: only once the player
 * has made a move of the solution, since that is the progress a close throws
 * away. Before the first move nothing is lost, and an alert in front of an
 * empty board would be asking about nothing.
 */
export function puzzleCloseNeedsConfirm(
  playerMoves: readonly string[],
): boolean {
  return playerMoves.length > 0;
}
