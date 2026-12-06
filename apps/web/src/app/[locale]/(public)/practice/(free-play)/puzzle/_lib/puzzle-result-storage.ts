import type { Attempt } from '@blindfold-chess/features/puzzle';

import { takeSessionItem, writeSessionItem } from '@/lib/storage/session-storage';

import type { SavePuzzleResultInput } from '../_actions/savePuzzleResult';

export type PuzzleResultPayload = {
  /** Full attempt history (correct and incorrect submits). */
  attempts: Attempt[];
  /** Space-separated SAN of the solution line to display on the result page. */
  solutionLine: string;
  /** Starting FEN of the puzzle, so the result page can render the position. */
  fen: string;
  /** Number of times the user peeked at the board during the run. */
  peekCount: number;
};

/** sessionStorage key under which a puzzle's result payload is stashed. */
export function puzzleResultStorageKey(positionId: string): string {
  return `puzzle_result_${positionId}`;
}

/**
 * Persist a puzzle result payload to sessionStorage for the `/result` page to
 * read back without a fresh DB fetch. Storage failures (private mode, quota)
 * are swallowed: a missing payload only degrades the result page, it must
 * never break the navigation that follows.
 *
 * Shared by the solved-puzzle handshake (`usePuzzleCompletion`) and the
 * "view result" link on an unsolved-but-attempted run, which write the same
 * payload shape under the same key.
 */
export function writePuzzleResult(positionId: string, payload: PuzzleResultPayload): void {
  writeSessionItem(puzzleResultStorageKey(positionId), JSON.stringify(payload));
}

/**
 * A `savePuzzleResult` call the session page could not make, handed to the
 * result page to make instead. See `usePuzzleCompletion` for when that
 * happens.
 */
export type PendingPuzzleSave = {
  input: SavePuzzleResultInput;
  /** The device time zone the original call would have sent. */
  timeZone: string | null;
};

function pendingPuzzleSaveStorageKey(positionId: string): string {
  return `puzzle_pending_save_${positionId}`;
}

/** Stash a save for the result page to retry. Fails soft like every write here. */
export function writePendingPuzzleSave(positionId: string, pending: PendingPuzzleSave): void {
  writeSessionItem(pendingPuzzleSaveStorageKey(positionId), JSON.stringify(pending));
}

/**
 * Read and remove the stashed save, so it is sent at most once even when the
 * result page mounts twice (StrictMode, a reload). `null` when there is none
 * or it does not parse.
 */
export function takePendingPuzzleSave(positionId: string): PendingPuzzleSave | null {
  const raw = takeSessionItem(pendingPuzzleSaveStorageKey(positionId));
  if (raw === null) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PendingPuzzleSave>;
    if (!parsed.input || typeof parsed.input.playerMoveCount !== 'number') return null;
    return { input: parsed.input, timeZone: parsed.timeZone ?? null };
  } catch {
    return null;
  }
}
