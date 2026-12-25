'use server';

import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';

import type { ToggleLikeResult } from '@/lib/db/like-actions';
import { resolveLikeActor } from '@/lib/likes/like-actor';
import { toggleTopicPostLikeForActor } from '@/lib/topic-posts/topic-post-writes';
import { validateUUID } from '@/lib/validations/uuid';

import type { TopicType } from '../_lib/constants';

/**
 * Shared "like / unlike a topic_post" entry point of the web, behind a thin
 * `"use server"` wrapper per topic type (squares, openings, chunks,
 * repertoires, puzzle, position-memory, ...). It validates the topic and
 * decides who is liking; the like itself is `toggleTopicPostLikeForActor`,
 * which the app's routes share.
 *
 * @design No `revalidatePath` — deliberate, do not re-add.
 * See the matching note on `performEntityToggleLike` in
 * `@/lib/db/like-actions` for the full rationale and the measurement. In
 * short: every page that renders a like count is uncached, so revalidation
 * changed nothing on screen, while forcing Next.js to re-render and ship the
 * caller's entire current page (256 KB on the home feed) with each like.
 * Removing it also removed this helper's `urlSegment` parameter, which
 * existed solely to build the default revalidate paths.
 *
 * Likes come from a signed-in member or a signed-out visitor
 * (`resolveLikeActor`). Whether the post exists and belongs to the topic is
 * checked for both; the block check and the author's notification are for a
 * member only — a visitor has no name to notify with and cannot be blocked
 * (see `performEntityToggleLike` in `@/lib/db/like-actions`).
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

  const actorResult = await resolveLikeActor();
  if ('error' in actorResult) {
    return { error: actorResult.error };
  }
  const { actor } = actorResult;

  return toggleTopicPostLikeForActor(actor, postId, { topicType, topicKey: topicIdentifier });
}
