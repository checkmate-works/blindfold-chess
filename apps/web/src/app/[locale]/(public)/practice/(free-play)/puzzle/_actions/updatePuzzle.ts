'use server';

import type { ActionResult } from '@/lib/action-types';
import { replacePuzzleSolution } from '@/lib/positions/puzzle-solution-writes';
import type { UpdatePositionEntryData } from '@/lib/positions/user-position-mutations';
import { updatePositionEntry } from '@/lib/positions/user-position-mutations';
import { normalizePuzzleMoves, validatePuzzleMutationData } from '@/lib/positions/validation';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export type UpdatePuzzleResult = ActionResult;

/**
 * Update a puzzle. All authoring fields (title, description, FEN, solution
 * moves) are mutable, matching the convention used by issue trackers, forums,
 * and Q&A platforms (GitHub, Discourse, Stack Overflow): the author retains
 * full editorial control and any drift between an edited puzzle and existing
 * comments is left to readers to interpret in light of the edit history at
 * `/history` (see `updatePositionEntry`'s `position_content_revisions` write).
 */
export async function updatePuzzle(
  data: UpdatePositionEntryData & {
    solutionMoves: Array<{ san: string; note?: string | null }>;
  }
): Promise<UpdatePuzzleResult> {
  const normalizedMoves = normalizePuzzleMoves(data.solutionMoves);

  return updatePositionEntry({
    kind: 'puzzle',
    rateLimit: RATE_LIMITS.updatePuzzle,
    data: {
      id: data.id,
      fen: data.fen,
      title: data.title,
      description: data.description,
      themeIds: data.themeIds,
      chunkIds: data.chunkIds,
    },
    validate: (userId) =>
      validatePuzzleMutationData({
        fen: data.fen,
        title: data.title,
        description: data.description,
        solutionMoves: normalizedMoves,
        userId,
      }),
    applyExtraWrites: (tx, positionId) => replacePuzzleSolution(tx, positionId, normalizedMoves),
  });
}
