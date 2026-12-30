/**
 * The half-moves of a game played over the board, after the `setupPlies`
 * it started with (an opening's line or a PGN's moves, already on the board
 * when the game began). The player played none of those, so every "has the
 * game been played yet" question goes through this count: a game started
 * from an opening and left before any move is not a game to recall, review,
 * publish or count, and taking back must stop where the game began.
 */
export function playedPlies(game: {
  readonly moves: readonly unknown[];
  readonly setupPlies?: number;
}): number {
  return Math.max(0, game.moves.length - (game.setupPlies ?? 0));
}

/**
 * The moves a game's row in a list counts ("12 moves"): full moves, a last
 * one only half played counted as one, of what was played in the game. The
 * moves set up before it began are left out: a game started ten moves into
 * an opening and over four moves later was a game of four moves, which is
 * also what the sheet at its end counts.
 *
 * It takes counts rather than a game, so that every row goes through this
 * one function: a game on the device has its list of moves, a published
 * game's summary only their number, with `setupPlies` null when it had none.
 * More set up than there are moves (a summary that does not add up) is no
 * moves, never a negative number.
 */
export function playedMoveCount(plies: {
  /** Every half-move of the game, those set up included. */
  readonly total: number;
  readonly setupPlies?: number | null;
}): number {
  return Math.ceil(Math.max(0, plies.total - (plies.setupPlies ?? 0)) / 2);
}
