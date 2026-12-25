'use server';

import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard } from '@/lib/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { deleteTopicPostForUser } from '@/lib/topic-posts/topic-post-writes';

export type DeletePostResult = ActionResult;

/**
 * Delete the signed-in member's own post or reply. This wrapper
 * authenticates the cookie session and charges the rate limit; the delete
 * itself is `deleteTopicPostForUser`, which the app's routes share.
 */
export async function deletePost(postId: string, locale: string): Promise<DeletePostResult> {
  assertSupportedLocale(locale);

  const guardResult = await authenticateAndGuard(RATE_LIMITS.deletePost);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  return deleteTopicPostForUser(user.id, postId);
}
