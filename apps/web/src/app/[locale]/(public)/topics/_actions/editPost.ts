'use server';

import { authenticateAndGuard } from '@/lib/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import type { EditTopicPostResult } from '@/lib/topic-posts/topic-post-writes';
import { editTopicPostForUser } from '@/lib/topic-posts/topic-post-writes';

export type EditPostResult = EditTopicPostResult;

/**
 * Edit a topic_post's text content (and, for `position_puzzle`, its spoiler
 * flag) in place. Author-only — the post owner is the sole party allowed to
 * rewrite their own comment. One action serves every topic type that hosts
 * `topic_posts`.
 *
 * This wrapper authenticates the cookie session and charges the rate limit;
 * what may be edited and how is `editTopicPostForUser`, which the app's
 * routes share.
 *
 * Returns the new server-side values on success so the optimistic UI in
 * CommentNode / the OP card can swap in the fresh content + updatedAt
 * without a round-trip.
 */
export async function editPost(
  postId: string,
  // Positional slot kept for the shared `EditPostAction` signature; the
  // caller (CommentNode / OpCard) swaps in the returned values directly.
  _locale: string,
  formData: FormData
): Promise<EditPostResult> {
  const guardResult = await authenticateAndGuard(RATE_LIMITS.editPost);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  return editTopicPostForUser(user.id, postId, {
    content: formData.get('content'),
    isSpoilerChecked: formData.get('isSpoiler') === 'on',
  });
}
