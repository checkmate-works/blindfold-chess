'use server';

import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';
import { eq } from 'drizzle-orm';

import { authenticateGuardAndRequireProfile } from '@/lib/auth';
import { db, topicPosts } from '@/lib/db';
import type { ToggleLikeResult } from '@/lib/db/like-actions';
import { toggleLikeForTarget } from '@/lib/db/like-actions';
import { assertNotBlocked } from '@/lib/moderation/block';
import { createNotification } from '@/lib/notifications/notification';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { validateUUID } from '@/lib/validations/uuid';

import type { TopicType } from '../_lib/constants';

/**
 * Shared "like / unlike a topic_post" core, behind a thin `"use server"`
 * wrapper per topic type (squares, openings, chunks, repertoires, puzzle,
 * position-memory, ...).
 *
 * @design No `revalidatePath` — deliberate, do not re-add.
 * See the matching note on `performEntityToggleLike` in
 * `@/lib/db/like-actions` for the full rationale and the measurement. In
 * short: every page that renders a like count is uncached, so revalidation
 * changed nothing on screen, while forcing Next.js to re-render and ship the
 * caller's entire current page (256 KB on the home feed) with each like.
 * Removing it also removed this helper's `urlSegment` parameter, which
 * existed solely to build the default revalidate paths.
 */
export async function toggleLikeBase(params: {
  postId: string;
  locale: string;
  topicIdentifier: string;
  topicType: TopicType;
  validateTopic: (identifier: string) => boolean | Promise<boolean>;
}): Promise<ToggleLikeResult> {
  const { postId, locale, topicIdentifier, topicType, validateTopic } = params;

  assertSupportedLocale(locale);

  const uuidError = validateUUID(postId, 'postId');
  if (uuidError) return uuidError;

  if (!(await validateTopic(topicIdentifier))) {
    return { error: `invalid${topicType.charAt(0).toUpperCase()}${topicType.slice(1)}` };
  }

  const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.toggleLike);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  // The post must be a live one in the topic that was just validated. `postId`
  // and the topic are separate action arguments, so validating the topic alone
  // says nothing about the post: without this a caller could name any public
  // topic and like — and so notify the author of — a post in a thread they
  // cannot see, or leave a like on a deleted or nonexistent id.
  const [post] = await db
    .select({
      userId: topicPosts.userId,
      topicType: topicPosts.topicType,
      topicKey: topicPosts.topicKey,
      deletedAt: topicPosts.deletedAt,
    })
    .from(topicPosts)
    .where(eq(topicPosts.id, postId))
    .limit(1);
  if (
    !post ||
    post.deletedAt !== null ||
    post.topicType !== topicType ||
    post.topicKey !== topicIdentifier
  ) {
    return { error: 'postNotFound' };
  }

  // Checked before toggling so a block rejects the like outright.
  const blocked = await assertNotBlocked(user.id, post.userId);
  if (blocked) return blocked;

  const { liked, likeCount } = await toggleLikeForTarget({
    userId: user.id,
    targetType: 'topic_post',
    targetId: postId,
  });

  // (createNotification no-ops when post.userId is null — anonymised author.)
  if (liked && post.userId !== user.id) {
    createNotification({
      userId: post.userId,
      actorId: user.id,
      type: 'like',
      targetType: 'topic_post',
      targetId: postId,
      metadata: { topicType, topicKey: topicIdentifier, postId },
    });
  }

  return {
    liked,
    likeCount,
  };
}
