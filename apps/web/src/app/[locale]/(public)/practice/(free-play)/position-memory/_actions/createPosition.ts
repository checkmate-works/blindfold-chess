'use server';

import type {
  CreatePositionEntryData,
  CreatePositionEntryResult,
} from '@/lib/positions/user-position-mutations';
import { createPositionEntry } from '@/lib/positions/user-position-mutations';
import { validatePositionMutationData } from '@/lib/positions/validation';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export type CreatePositionResult = CreatePositionEntryResult;

export async function createPosition(data: CreatePositionEntryData): Promise<CreatePositionResult> {
  return createPositionEntry({
    kind: 'memory',
    rateLimit: RATE_LIMITS.createPosition,
    data,
    validate: (userId) =>
      validatePositionMutationData({
        fen: data.fen,
        title: data.title,
        description: data.description,
        userId,
      }),
  });
}
