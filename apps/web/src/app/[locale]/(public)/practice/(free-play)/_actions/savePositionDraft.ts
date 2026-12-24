'use server';

import type { PositionDraftPayload } from '@blindfold-chess/features/position-draft';

import { authenticateAndGuard } from '@/lib/auth';
import { savePositionDraftForUser } from '@/lib/position-drafts/store';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { handleServerActionError } from '@/lib/server-action-error';

import type { DraftConflictResult } from '../_lib/draft-conflict-result';

/**
 * Server Action: save new content into the member's draft `id`, on top of the
 * revision the editor last saw (`baseRevision`).
 *
 * A draft saved by another device since then is answered with
 * `draftConflict` and only the current revision and its `updatedAt` (ISO
 * 8601): the editor needs the revision to overwrite it on purpose and the
 * time to show the member which version is which, and the row's payload
 * stays on the server until the member chooses to load it. Every other
 * failure is an error code from the store or the guard.
 */
export async function savePositionDraft(input: {
  id: string;
  baseRevision: number;
  payload: PositionDraftPayload;
}): Promise<{ success: true; revision: number } | { error: string } | DraftConflictResult> {
  try {
    const guardResult = await authenticateAndGuard(RATE_LIMITS.savePositionDraft);
    if ('error' in guardResult) {
      return { error: guardResult.error };
    }
    if (typeof input?.id !== 'string') {
      return { error: 'notFound' };
    }
    const result = await savePositionDraftForUser(guardResult.user.id, input.id, {
      baseRevision: input.baseRevision,
      payload: input.payload,
    });
    if (result.ok) {
      return { success: true, revision: result.revision };
    }
    if (result.error === 'draftConflict' && 'current' in result) {
      return {
        error: 'draftConflict',
        currentRevision: result.current.revision,
        currentUpdatedAt: result.current.updatedAt.toISOString(),
      };
    }
    return { error: result.error };
  } catch (error) {
    return handleServerActionError(error, '[savePositionDraft]');
  }
}
