import type { Side } from "@blindfold-chess/types";

import { getMovingSide } from "../game-play/fen-utils";
import type { MoveOperationLog } from "./types";

/**
 * Operation-log ↔ move-index alignment.
 *
 * Operation logs are recorded one entry per PLAYER move, while the move list
 * indexes every half-move. The single alignment rule — `logs[i]` belongs to
 * the i-th player move — lives here so every surface that marks a move by
 * its aid (the web's move list and game details, the shared game's replay,
 * the mobile review) agrees on which move a log is.
 */

/** True iff at least one counter on the log entry is non-zero. */
export function hasOps(log: MoveOperationLog): boolean {
  return (
    log.peekCount > 0 ||
    log.undoCount > 0 ||
    (log.movePeekCount ?? 0) > 0 ||
    (log.invalidCount ?? 0) > 0
  );
}

/**
 * Indices into `moves[]` that the player played: `logs[i]` aligns with
 * `getPlayerMoveIndices(...)[i]`.
 *
 * `setupPlies` is the seeded prefix length (`Game.setupPlies`): those
 * leading moves were pre-played at setup, so no log entry exists for them
 * even when they are the player's colour — alignment starts after them.
 */
export function getPlayerMoveIndices(
  movesLength: number,
  startingFen: string | undefined,
  playerSide: Side,
  setupPlies = 0,
): number[] {
  const result: number[] = [];
  for (let i = Math.max(0, setupPlies); i < movesLength; i++) {
    if (getMovingSide(i, startingFen) === playerSide) result.push(i);
  }
  return result;
}

/**
 * The log entry aligned with a given `moves[]` index, or null when the index
 * is not a player move or the log has no entry for it (e.g. an in-progress
 * move not yet committed).
 */
export function logForMovesIndex(
  movesIndex: number | undefined,
  playerMoveIndices: readonly number[],
  logs: readonly MoveOperationLog[],
): MoveOperationLog | null {
  if (movesIndex === undefined) return null;
  const logIndex = playerMoveIndices.indexOf(movesIndex);
  if (logIndex === -1 || logIndex >= logs.length) return null;
  return logs[logIndex];
}

/** One non-zero counter of a move's log entry. */
export type OperationCount =
  | { kind: "peek" | "undo" | "hint"; count: number }
  | { kind: "invalid"; count: number; attempts: string[] };

/**
 * A single move's non-zero counters, in a fixed order (peek, undo, hint,
 * invalid). The invalid entry carries the rejected move texts (e.g.
 * `["Nf3", "Bb4"]`) when they were captured, so a review can show *what* was
 * tried, not just how many attempts — see `MoveOperationLog.invalidAttempts`.
 * Kept as an array (not pre-joined) so a renderer can lay each one out on
 * its own. The labels are each surface's own.
 */
export function operationCounts(log: MoveOperationLog): OperationCount[] {
  const counts: OperationCount[] = [];
  if (log.peekCount > 0) counts.push({ kind: "peek", count: log.peekCount });
  if (log.undoCount > 0) counts.push({ kind: "undo", count: log.undoCount });
  if ((log.movePeekCount ?? 0) > 0) {
    counts.push({ kind: "hint", count: log.movePeekCount ?? 0 });
  }
  if ((log.invalidCount ?? 0) > 0) {
    counts.push({
      kind: "invalid",
      count: log.invalidCount ?? 0,
      attempts: (log.invalidAttempts ?? []).filter(
        (s): s is string => typeof s === "string",
      ),
    });
  }
  return counts;
}
