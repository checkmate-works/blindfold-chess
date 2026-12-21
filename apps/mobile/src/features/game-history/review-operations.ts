import {
  computeGameStats,
  getPlayerMoveIndices,
  markerForLog,
  sumOperationLogs,
  type MoveMarker,
  type MoveOperationLog,
  type OperationTotals,
} from "@blindfold-chess/features/game-record";

import type { ReviewedGame } from "./reviewed-game";

type OperationRecord = Pick<
  ReviewedGame,
  | "moves"
  | "startingFen"
  | "setupPlies"
  | "playerColor"
  | "operationLogs"
  | "operationTotals"
>;

/** How a reviewed game was played. */
export type OperationSummary = {
  /**
   * The player's moves, split by whether any aid (a peek at the board, a
   * legal-move hint, a take-back) went into them. An illegal attempt is a
   * mistake, not an aid, so a move that only had one still counts as played
   * without aid, as the Exp purity multiplier counts it
   * (`computeGameStats`). Null when the game kept no per-move record.
   */
  moves: { played: number; unaided: number; aided: number } | null;
  /**
   * Every peek, take-back, hint and illegal attempt of the game. The stored
   * lifetime totals when there are any: a take-back deletes its move's
   * record, peeks and all, so the per-move records alone would undercount
   * exactly the aid a take-back hid. A game saved before the totals were
   * kept falls back to summing what its per-move records still hold.
   */
  totals: OperationTotals;
};

/**
 * The review's summary of how the game was played, or null for a game
 * saved before any of it was recorded.
 */
export function summarizeOperations(
  game: Pick<OperationRecord, "operationLogs" | "operationTotals">,
): OperationSummary | null {
  const logs = game.operationLogs;
  if (logs === undefined && game.operationTotals === undefined) return null;
  let moves: OperationSummary["moves"] = null;
  if (logs !== undefined) {
    const stats = computeGameStats(logs);
    moves = {
      played: stats.totalMoves,
      unaided: stats.totalMoves - stats.aidedMoves,
      aided: stats.aidedMoves,
    };
  }
  return {
    moves,
    totals: game.operationTotals ?? sumOperationLogs(logs ?? []),
  };
}

/**
 * The per-move records keyed by the index of the move in `moves` they
 * belong to, by the alignment every surface shares (`getPlayerMoveIndices`):
 * the i-th record is the i-th move of the player's colour.
 *
 * The first `setupPlies` moves of a game, on the device or published, were
 * set up (an opening line, a pasted PGN), not played, and have no record
 * even when they are the player's colour, so the alignment starts after
 * them; otherwise every record would land a setup move early. A game with
 * no `setupPlies` was played from its first move and has none to skip.
 */
export function operationLogsByMoveIndex(
  game: OperationRecord,
): Map<number, MoveOperationLog> {
  const logs = game.operationLogs ?? [];
  const indices = getPlayerMoveIndices(
    game.moves.length,
    game.startingFen,
    game.playerColor,
    game.setupPlies,
  );
  return new Map(
    indices.slice(0, logs.length).map((moveIndex, i) => [moveIndex, logs[i]]),
  );
}

/** What stood out on a move that took aid or an illegal attempt. */
export type AidMarker = Exclude<MoveMarker, "clean">;

/**
 * The marker a move gets in the review's move list: its most severe one
 * (illegal, then take-back, peek, hint), or null for a move with nothing to
 * mark.
 */
export function aidMarkerOf(
  log: MoveOperationLog | undefined,
): AidMarker | null {
  if (!log) return null;
  const marker = markerForLog(log);
  return marker === "clean" ? null : marker;
}

/** The markers in their severity order, for a legend. */
export const AID_MARKERS: readonly AidMarker[] = [
  "illegal",
  "takeback",
  "peek",
  "hint",
];

/** The markers that occur in a game, in severity order. */
export function aidMarkersIn(logs: Iterable<MoveOperationLog>): AidMarker[] {
  const present = new Set<AidMarker>();
  for (const log of logs) {
    const marker = aidMarkerOf(log);
    if (marker) present.add(marker);
  }
  return AID_MARKERS.filter((m) => present.has(m));
}
