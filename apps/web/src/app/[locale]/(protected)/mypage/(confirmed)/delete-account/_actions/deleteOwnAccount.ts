'use server';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard } from '@/lib/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { deleteAccount } from '@/lib/users/delete-account';

export type DeleteOwnAccountResult = ActionResult;

/**
 * Delete the caller's own account (anonymizing retained UGC — see
 * `deleteAccount` for the policy). The client signs the user out and
 * redirects after a successful call.
 *
 * @param input.deleteArticles - the member ticked "also delete my published
 *   articles". Anything but a literal `true` (the action is callable with any
 *   payload) counts as not ticked, so the irreversible choice is never made
 *   by accident; drafts are deleted either way.
 */
export async function deleteOwnAccount(input: {
  deleteArticles: boolean;
}): Promise<DeleteOwnAccountResult> {
  const guardResult = await authenticateAndGuard(RATE_LIMITS.deleteAccount);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  const deleteArticles = input?.deleteArticles === true;
  const result = await deleteAccount(user.id, { deleteArticles });
  if (!result.ok) {
    return { error: result.error };
  }

  return { success: true };
}
