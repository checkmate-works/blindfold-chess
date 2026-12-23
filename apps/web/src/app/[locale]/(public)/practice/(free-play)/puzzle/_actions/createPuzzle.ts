'use server';

import { puzzleSolutions } from '@/lib/db';
import type {
  CreatePositionEntryData,
  CreatePositionEntryResult,
} from '@/lib/positions/user-position-mutations';
import { createPositionEntry } from '@/lib/positions/user-position-mutations';
import { normalizePuzzleMoves, validatePuzzleMutationData } from '@/lib/positions/validation';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export type CreatePuzzleResult = CreatePositionEntryResult;

export async function createPuzzle(
  data: CreatePositionEntryData & {
    solutionMoves: Array<{ san: string; note?: string | null }>;
  }
): Promise<CreatePuzzleResult> {
  const normalizedMoves = normalizePuzzleMoves(data.solutionMoves);

  return createPositionEntry({
    kind: 'puzzle',
    rateLimit: RATE_LIMITS.createPuzzle,
    data: {
      fen: data.fen,
      title: data.title,
      description: data.description,
      themeIds: data.themeIds,
      chunkIds: data.chunkIds,
      forkedFromId: data.forkedFromId,
    },
    validate: (userId) =>
      validatePuzzleMutationData({
        fen: data.fen,
        title: data.title,
        description: data.description,
        solutionMoves: normalizedMoves,
        userId,
      }),
    applyExtraWrites: async (tx, positionId) => {
      await tx.insert(puzzleSolutions).values({
        positionId,
        solutionMoves: normalizedMoves,
      });
    },
  });
}
