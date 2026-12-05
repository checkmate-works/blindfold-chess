import { operationCounts } from '@blindfold-chess/features/game-record';

import type { MoveOperationLog } from '@/lib/games/saved-game-types';

/**
 * Operation-log ↔ move-index alignment. The rule itself (`logs[i]` belongs
 * to the i-th player move) is shared with the mobile review, so it lives in
 * `@blindfold-chess/features/game-record`; this module re-exports it for the
 * web's callers and adds the web's labelled rows.
 */
export {
  getPlayerMoveIndices,
  hasOps,
  logForMovesIndex,
} from '@blindfold-chess/features/game-record';

export type OpsRow = { label: string; value: number; attempts?: string[] };

/**
 * A single move's non-zero op counters as display rows, in a fixed order
 * (peek, undo, hints, invalid) — `operationCounts` with this surface's
 * labels. `attempts` on the invalid row carries the rejected move texts
 * (e.g. ["Nf3", "Bb4"]) when captured, so a review can show *what* was
 * tried, not just how many attempts. Kept as an array (not pre-joined) so the
 * renderer can lay each one out as its own chip. Shared by `OpsPopover` (the
 * live play move list) and the shared-game per-move position panel so both
 * render identically from the same log entry.
 */
export function buildOpsRows(
  log: MoveOperationLog,
  labels: { peek: string; undo: string; hints: string; invalid: string }
): OpsRow[] {
  return operationCounts(log).map((entry) => {
    switch (entry.kind) {
      case 'peek':
        return { label: labels.peek, value: entry.count };
      case 'undo':
        return { label: labels.undo, value: entry.count };
      case 'hint':
        return { label: labels.hints, value: entry.count };
      case 'invalid':
        return {
          label: labels.invalid,
          value: entry.count,
          attempts: entry.attempts.length > 0 ? entry.attempts : undefined,
        };
    }
  });
}
