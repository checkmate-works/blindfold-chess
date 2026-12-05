import { getMovingSide } from "@blindfold-chess/features/game-play";
import {
  computeGameStats,
  markerForLog,
  sumOperationLogs,
  type MoveMarker,
  type MoveOperationLog,
  type OperationTotals,
} from "@blindfold-chess/features/game-record";

import type { SavedGame } from "./game-history";

type OperationRecord = Pick<
  SavedGame,
  "moves" | "startingFen" | "playerColor" | "operationLogs" | "operationTotals"
>;

/** How a saved game was played, for its review. */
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
 * belong to. One record is kept per player move, in order, so the i-th
 * record is the player's i-th move; a game on the device always starts
 * from its first move (no moves are played in for it at setup), so the
 * count starts at the first move the player's side makes.
 */
export function operationLogsByMoveIndex(
  game: OperationRecord,
): Map<number, MoveOperationLog> {
  const logs = game.operationLogs ?? [];
  const byIndex = new Map<number, MoveOperationLog>();
  let next = 0;
  for (let i = 0; i < game.moves.length && next < logs.length; i++) {
    if (getMovingSide(i, game.startingFen) !== game.playerColor) continue;
    byIndex.set(i, logs[next]);
    next += 1;
  }
  return byIndex;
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

/** One counter of a move's breakdown. */
export type OperationCount =
  | { kind: "peek" | "undo" | "hint"; count: number }
  | { kind: "invalid"; count: number; attempts: string[] };

/**
 * A move's non-zero counters, peeks first and illegal attempts last, the
 * latter with the moves that were tried when they were recorded.
 */
export function operationBreakdown(log: MoveOperationLog): OperationCount[] {
  const rows: OperationCount[] = [];
  if (log.peekCount > 0) rows.push({ kind: "peek", count: log.peekCount });
  if (log.undoCount > 0) rows.push({ kind: "undo", count: log.undoCount });
  if ((log.movePeekCount ?? 0) > 0) {
    rows.push({ kind: "hint", count: log.movePeekCount });
  }
  if ((log.invalidCount ?? 0) > 0) {
    rows.push({
      kind: "invalid",
      count: log.invalidCount ?? 0,
      attempts: (log.invalidAttempts ?? []).filter(
        (s): s is string => typeof s === "string",
      ),
    });
  }
  return rows;
}
