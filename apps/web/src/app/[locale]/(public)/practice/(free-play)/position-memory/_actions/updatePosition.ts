'use server';

import type { ActionResult } from '@/lib/action-types';
import type { UpdatePositionEntryData } from '@/lib/positions/user-position-mutations';
import { updatePositionEntry } from '@/lib/positions/user-position-mutations';
import { validatePositionMutationData } from '@/lib/positions/validation';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export type UpdatePositionResult = ActionResult;

export async function updatePosition(data: UpdatePositionEntryData): Promise<UpdatePositionResult> {
  return updatePositionEntry({
    kind: 'memory',
    rateLimit: RATE_LIMITS.updatePosition,
    data: {
      id: data.id,
      fen: data.fen,
      title: data.title,
      description: data.description,
      themeIds: data.themeIds,
      chunkIds: data.chunkIds,
    },
    validate: (userId) =>
      validatePositionMutationData({
        fen: data.fen,
        title: data.title,
        description: data.description,
        userId,
      }),
  });
}
