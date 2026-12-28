'use server';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard } from '@/lib/auth';
import { deletePositionDraftForUser } from '@/lib/position-drafts/store';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { handleServerActionError } from '@/lib/server-action-error';

/**
 * Server Action: discard the member's draft `id`, whatever its revision —
 * discarding is a choice about the draft as a whole, not an edit that could
 * overwrite another device's work. With `revision`, only a draft still at it. A draft that is already gone (published
 * or discarded elsewhere) is `notFound`, which callers treat as done.
 */
export async function deletePositionDraft(input: {
  id: string;
  revision?: number;
}): Promise<ActionResult> {
  try {
    const guardResult = await authenticateAndGuard(RATE_LIMITS.deletePositionDraft);
    if ('error' in guardResult) {
      return { error: guardResult.error };
    }
    if (typeof input?.id !== 'string') {
      return { error: 'notFound' };
    }
    const result = await deletePositionDraftForUser(guardResult.user.id, input.id, input.revision);
    return result.ok ? { success: true } : { error: result.error };
  } catch (error) {
    return handleServerActionError(error, '[deletePositionDraft]');
  }
}
