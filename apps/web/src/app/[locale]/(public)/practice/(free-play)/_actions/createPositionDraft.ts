'use server';

import type {
  PositionDraftKind,
  PositionDraftPayload,
} from '@blindfold-chess/features/position-draft';

import { authenticateAndGuard } from '@/lib/auth';
import { createPositionDraftForUser } from '@/lib/position-drafts/store';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { handleServerActionError } from '@/lib/server-action-error';

/**
 * Server Action: start a server-side draft (a `position_drafts` row) of an
 * unpublished puzzle or position-memory problem.
 *
 * Called by a creation flow once its content has changed, never on opening
 * the editor: an empty row per visit would eat into the per-user draft cap. The kind and payload are re-validated by the store; its error
 * codes (`draftInvalid`, `draftTooLarge`, `draftVersionUnsupported`,
 * `draftExists`, `draftLimitReached`, `profileRequired`) and the guard's (`signInRequired`,
 * `banned`, `rateLimited`) are passed through as-is for the editor to map.
 *
 * @param input.id - A UUID the editor chose for the draft. Sent again after a
 *   lost answer, it is refused as `draftExists` instead of creating a second
 *   draft.
 */
export async function createPositionDraft(input: {
  id: string;
  kind: PositionDraftKind;
  payload: PositionDraftPayload;
}): Promise<{ success: true; id: string; revision: number } | { error: string }> {
  try {
    const guardResult = await authenticateAndGuard(RATE_LIMITS.createPositionDraft);
    if ('error' in guardResult) {
      return { error: guardResult.error };
    }
    const result = await createPositionDraftForUser(guardResult.user.id, {
      id: input?.id,
      kind: input?.kind,
      payload: input?.payload,
    });
    if (!result.ok) {
      return { error: result.error };
    }
    return { success: true, id: result.draft.id, revision: result.draft.revision };
  } catch (error) {
    return handleServerActionError(error, '[createPositionDraft]');
  }
}
