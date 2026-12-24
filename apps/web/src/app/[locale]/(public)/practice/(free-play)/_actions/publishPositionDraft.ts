'use server';

import type { PositionDraftKind } from '@blindfold-chess/features/position-draft';

import { authenticateAndGuard } from '@/lib/auth';
import { publishPositionDraftForUser } from '@/lib/position-drafts/publish';
import type { CreatePositionEntryResult } from '@/lib/positions/user-position-mutations';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { handleServerActionError } from '@/lib/server-action-error';

import type { DraftConflictResult } from '../_lib/draft-conflict-result';

/**
 * Server Action: publish the member's draft `id` as a new puzzle or
 * position-memory entry, from the content stored on the server at
 * `baseRevision`, and delete the draft in the same transaction.
 *
 * Publishing is posting, so it spends the same rate limit as creating that
 * kind directly (`createPuzzle` / `createPosition`) rather than the looser
 * draft limits — otherwise drafts would be a way around the posting limit.
 *
 * A draft saved since `baseRevision` is `draftConflict` with only the current
 * revision and its `updatedAt` (ISO 8601), as `savePositionDraft` answers.
 * Every other result is the creation core's, unchanged.
 */
export async function publishPositionDraft(input: {
  id: string;
  kind: PositionDraftKind;
  baseRevision: number;
}): Promise<CreatePositionEntryResult | DraftConflictResult> {
  try {
    const rateLimit =
      input?.kind === 'puzzle' ? RATE_LIMITS.createPuzzle : RATE_LIMITS.createPosition;
    const guardResult = await authenticateAndGuard(rateLimit);
    if ('error' in guardResult) {
      return { error: guardResult.error };
    }
    if (typeof input?.id !== 'string') {
      return { error: 'notFound' };
    }
    const result = await publishPositionDraftForUser(guardResult.user.id, input.id, {
      kind: input.kind,
      baseRevision: input.baseRevision,
    });
    if ('error' in result && result.error === 'draftConflict' && 'current' in result) {
      return {
        error: 'draftConflict',
        currentRevision: result.current.revision,
        currentUpdatedAt: result.current.updatedAt.toISOString(),
      };
    }
    return result;
  } catch (error) {
    return handleServerActionError(error, '[publishPositionDraft]');
  }
}
