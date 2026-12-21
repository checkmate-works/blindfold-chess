'use server';

import type { ActionResult } from '@/lib/action-types';
import { removeMemberArticleByModerator } from '@/lib/articles/member-article-mutations';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';

import { requireAdmin } from '../../_lib/auth';

type RemoveMemberArticleError = 'unauthorized' | 'reasonRequired' | 'reasonTooLong' | 'notFound';

/**
 * Takes a member's article down, with the admin's reason recorded in the audit
 * log as `remove_article` on target type `article`.
 *
 * Not a physical delete: the row stays with `status = 'removed'`, which every
 * public read already treats as not visible (they all require
 * `status = 'published'`), and the kept row is the evidence a report was
 * resolved against. The author's copy of the article remains theirs to delete.
 *
 * Editorial articles are refused as `notFound`, as are missing ones and ones
 * already taken down, so a repeated click writes no second audit row. The
 * status change, the audit row and the expiry of the public page all happen in
 * `removeMemberArticleByModerator`; this action only checks the caller is an
 * admin, validates the reason and resolves the IP outside the transaction.
 *
 * The result is typed with `ActionResult` rather than the admin
 * `AdminActionResult`, because `notFound` has no English message in the admin
 * error table yet; until it has one the confirmation modal shows the bare
 * code. Switch to `AdminActionResult` when the message is added.
 */
export async function removeMemberArticle(
  id: string,
  reason: string
): Promise<ActionResult<Record<never, never>, RemoveMemberArticleError>> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  const reasonResult = validateModerationReason(reason);
  if ('error' in reasonResult) {
    return reasonResult;
  }

  const ipAddress = await getClientIp();

  const removed = await removeMemberArticleByModerator({
    articleId: id,
    actorId: auth.userId,
    reason: reasonResult.trimmed,
    ipAddress,
  });
  if (!removed.ok) {
    return { error: removed.error };
  }

  return { success: true };
}
