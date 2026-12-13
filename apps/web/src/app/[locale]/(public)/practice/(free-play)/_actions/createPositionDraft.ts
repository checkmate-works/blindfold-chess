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
 * Called by the first explicit "Save draft" of a creation flow, never on
 * opening the editor: an empty row per visit would eat into the per-user
 * draft cap. The kind and payload are re-validated by the store; its error
 * codes (`draftInvalid`, `draftTooLarge`, `draftVersionUnsupported`,
 * `draftLimitReached`, `profileRequired`) and the guard's (`signInRequired`,
 * `banned`, `rateLimited`) are passed through as-is for the editor to map.
 */
export async function createPositionDraft(input: {
  kind: PositionDraftKind;
  payload: PositionDraftPayload;
}): Promise<{ success: true; id: string; revision: number } | { error: string }> {
  try {
    const guardResult = await authenticateAndGuard(RATE_LIMITS.createPositionDraft);
    if ('error' in guardResult) {
      return { error: guardResult.error };
    }
    const result = await createPositionDraftForUser(guardResult.user.id, {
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
