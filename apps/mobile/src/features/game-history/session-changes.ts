/**
 * Whether an AI-game session has anything of its own to write to the
 * device.
 *
 * @description
 * A session starts either from nothing (a new game) or from a saved game
 * (resumed from the history). A resumed game is already on the device as it
 * was loaded, so writing it again on open would only move its "last played"
 * time (`finishedAt`) to now — lifting a game the player merely looked at to
 * the top of the history — and closing it would announce "Game saved" for a
 * save that changed nothing.
 *
 * So a session writes, and says it did, only once the game differs from
 * where it started:
 *
 * - the moves differ (a move played, or one taken back — compared move by
 *   move, since undoing one and playing another leaves the count alone);
 * - for a resumed game, also a result (a resignation ends it without a
 *   move), the game's preferences changed from the session's gear, or its
 *   audit record grown (a peek, a settings change later changed back): a
 *   peek that was never written would be forgotten by the next resume, and
 *   the peek count is what the 1dan requirement is graded on.
 *
 * A new game keeps its old rule: nothing is written before its first move,
 * so a game resigned or re-configured before any move leaves no row. That
 * holds for a new game that starts with moves already on the board (an
 * opening's line, a PGN's moves) too, which is why whether the game was
 * resumed is said (`SessionStart.resumed`) rather than read off its moves:
 * such a game has moves at its start without being on the device.
 *
 * Once a session has written, it keeps writing even if the game returns to
 * where it started (every move undone): the device now holds the
 * in-between state, which must be overwritten. That stickiness is the
 * caller's: it keeps the answer once it is true.
 */
export type SessionState = {
  readonly moves: readonly string[];
  /** The game's result, absent while in progress. */
  readonly result?: string | null;
  /** The game's preferences, serialised so that two snapshots compare. */
  readonly prefsKey: string;
  /**
   * The game's audit record (operation totals, settings change log),
   * serialised the same way. Optional for a caller that keeps none.
   */
  readonly recordKey?: string;
};

/** Where a session started: a saved game picked up, or a new game. */
export type SessionStart = SessionState & {
  /** Whether the game was resumed from the device rather than begun. */
  readonly resumed: boolean;
};

export function differsFromStart(
  start: SessionStart,
  current: SessionState,
): boolean {
  if (!sameMoves(start.moves, current.moves)) return true;
  if (!start.resumed) return false;
  return (
    Boolean(current.result) ||
    current.prefsKey !== start.prefsKey ||
    current.recordKey !== start.recordKey
  );
}

function sameMoves(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((move, i) => move === b[i]);
}
