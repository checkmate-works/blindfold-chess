/**
 * Topic Post Writes (投稿・返信の編集・削除・いいねのコア) — what a member
 * may do to a post or reply that already exists: edit and delete their own,
 * and like anyone's.
 *
 * @design One core, two entry points
 * The web's Server Actions (`topics/_actions/editPost.ts`, `deletePost.ts`,
 * `toggleLike.ts`) and the mobile API's routes call these functions once
 * they have authenticated the member in their own way (cookie session or
 * bearer token) and charged the same rate-limit budget. Every rule after
 * that lives here only, so the two cannot drift apart on what may be
 * written, whom it is refused for, or whom it notifies. Creating a post or
 * reply has its own core of the same kind, `topics/_lib/insert-topic-post.ts`;
 * comments on published games have theirs in `@/lib/games/game-comment-writes.ts`,
 * which this follows.
 *
 * They live outside a `'use server'` file on purpose: every export of such a
 * file is an action a browser can call with arguments of its choosing, and a
 * member handed in as an argument would let it write as anyone.
 *
 * Authentication, the rate limit, the profile requirement and the app's
 * narrower rule for which comments it may show stay in each entry point.
 *
 * Errors are the web's codes (`notFound`, `unauthorized`, `alreadyDeleted`,
 * the content rule's, the terms', a block's); the web returns them as they
 * are and the app's routes map them with `topicCommentRefusal`.
 */
import { eq } from 'drizzle-orm';
import 'server-only';

import { db, topicPosts } from '@/lib/db';
import type { LikeState, ToggleLikeResult } from '@/lib/db/like-actions';
import { toggleLikeForTarget } from '@/lib/db/like-actions';
import { getLikeMeta } from '@/lib/db/like-queries';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import type { LikeActor } from '@/lib/likes/like-actor';
import { assertNotBlocked } from '@/lib/moderation/block';
import { createNotification } from '@/lib/notifications/notification';
import { createAdminClient } from '@/lib/supabase/admin';
import { type AuthoredPostLookup, loadAuthoredPost } from '@/lib/topic-posts';
import {
  deletePostCore,
  purgePostImageAttachmentsFromStorage,
} from '@/lib/topic-posts/delete-core';
import { logActivityEvent } from '@/lib/users/activity-log';
import { validateContentValue } from '@/lib/validations/content';

import { planPostEdit } from '@/app/[locale]/(public)/topics/_lib/post-edit-plan';

/** The `likes.target_type` of a like on a post or reply. */
export const TOPIC_POST_LIKE_TARGET = 'topic_post';

/**
 * Narrows a write to the posts of one topic. The web's edit and delete name
 * a post by its id alone; the app's URLs name the topic too, and a post of
 * another topic is then `notFound`, so a route for one topic cannot be used
 * to reach into another.
 */
export type TopicPostScope = { topicType: string; topicKey: string };

/** The member's own live post, within `scope` when one is given. */
async function loadOwnPost(
  postId: string,
  userId: string,
  scope: TopicPostScope | undefined
): Promise<AuthoredPostLookup> {
  const lookup = await loadAuthoredPost(postId, userId);
  if ('error' in lookup || !scope) return lookup;
  const { post } = lookup;
  const inScope = post.topicType === scope.topicType && post.topicKey === scope.topicKey;
  return inScope ? lookup : { error: 'notFound' };
}

export type EditTopicPostResult =
  { success: true; content: string; isSpoiler: boolean; updatedAt: Date } | { error: string };

/**
 * Edit the text of `userId`'s own post or reply in place (and, for
 * `position_puzzle`, its spoiler flag).
 *
 * Semantics intentionally narrow:
 *   - Soft-deleted posts cannot be edited (tombstones are final).
 *   - `replyPermission` is NOT editable here — it's a top-level-post knob
 *     hidden from end users today; surfacing it as edit-only would create
 *     an unintended write path.
 *   - Attachments (PGN/FEN/image/video/embed) are NOT touched.
 *   - If neither content nor isSpoiler would change, the DB write is
 *     skipped so `updatedAt` does not advance — this keeps the "(edited)"
 *     indicator (derived from `updatedAt > createdAt`) honest.
 *
 * The current terms are required even though the post may predate them: the
 * edit is new text others read. The text check needs no reset: its verdict
 * is bound to the hash of the text it judged, so the edited post is
 * unchecked again on its own and stays out of other members' apps until the
 * periodic check passes the new text.
 *
 * `isSpoilerChecked` is the form's spoiler switch; leave it out, as a caller
 * without one does, and the flag stays as it is.
 *
 * Returns the new server-side values so a caller can swap them in without a
 * round trip.
 */
export async function editTopicPostForUser(
  userId: string,
  postId: string,
  input: { content: unknown; isSpoilerChecked?: boolean },
  scope?: TopicPostScope
): Promise<EditTopicPostResult> {
  // Editing rewrites text other members read. Posts written before terms
  // acceptance was recorded, or under an older version, have no record of
  // the current one, so the edit is what has to be gated.
  const termsError = await requireCurrentTermsAcceptance(userId);
  if (termsError) return termsError;

  const lookup = await loadOwnPost(postId, userId, scope);
  if ('error' in lookup) {
    return { error: lookup.error };
  }
  const { post } = lookup;

  const contentResult = validateContentValue(input.content);
  if ('error' in contentResult) {
    return { error: contentResult.error };
  }

  const plan = planPostEdit(post, {
    content: contentResult.content,
    isSpoilerChecked: input.isSpoilerChecked ?? post.isSpoiler,
  });

  if (!plan) {
    // No-op edit (the form was saved without changes). Return the existing
    // values so the caller doesn't show a stale "(edited)" mark on a row
    // whose `updatedAt` did not move.
    return {
      success: true,
      content: post.content,
      isSpoiler: post.isSpoiler,
      // Re-read from DB to avoid drift; cheap because we already have the
      // row's id and the column is a fixed-width timestamp.
      updatedAt: await readUpdatedAt(postId),
    };
  }

  const now = new Date();
  await db
    .update(topicPosts)
    .set({
      content: plan.content,
      isSpoiler: plan.isSpoiler,
      updatedAt: now,
    })
    .where(eq(topicPosts.id, postId));

  logActivityEvent({
    userId,
    action: 'edit_post',
    targetType: 'topic_post',
    targetId: postId,
    metadata: {
      topicType: post.topicType,
      topicKey: post.topicKey,
      changes: plan.changes,
    },
  });

  return {
    success: true,
    content: plan.content,
    isSpoiler: plan.isSpoiler,
    updatedAt: now,
  };
}

async function readUpdatedAt(postId: string): Promise<Date> {
  const [row] = await db
    .select({ updatedAt: topicPosts.updatedAt })
    .from(topicPosts)
    .where(eq(topicPosts.id, postId))
    .limit(1);
  return row?.updatedAt ?? new Date();
}

/**
 * Delete `userId`'s own post or reply. A soft delete: the row stays, so
 * replies under it keep their place. Not gated on the terms, like every
 * deletion: it removes text rather than publishing any.
 */
export async function deleteTopicPostForUser(
  userId: string,
  postId: string,
  scope?: TopicPostScope
): Promise<{ success: true } | { error: string }> {
  const lookup = await loadOwnPost(postId, userId, scope);
  if ('error' in lookup) {
    return { error: lookup.error };
  }

  // The service-role client, not the author's session: no client role may
  // delete from the post-images bucket, so that an author cannot remove the
  // bytes of a live post directly through the Storage API, skipping the ban
  // and rate-limit guard of the entry point and leaving attachment rows that
  // point at nothing. The paths come from the attachment rows of a post this
  // function has just confirmed the caller wrote, so the authorization the
  // policy used to give is done here.
  await purgePostImageAttachmentsFromStorage(postId, createAdminClient(), 'deletePost');

  // `requireNotDeleted: true` makes the soft-delete idempotent: a stale
  // tab that re-submits the action lands on a no-op write rather than
  // re-stamping `deletedAt`.
  await deletePostCore(postId, { requireNotDeleted: true });

  return { success: true };
}

/** The author of the live post `postId` of the topic `scope`, or `undefined` when there is none. */
async function likeablePostAuthor(
  postId: string,
  scope: TopicPostScope
): Promise<{ userId: string | null } | undefined> {
  // The post must be a live one in the topic the caller has just validated.
  // The post and the topic arrive as separate arguments, so validating the
  // topic alone says nothing about the post: without this a caller could
  // name any public topic and like — and so notify the author of — a post in
  // a thread they cannot see, or leave a like on a deleted or nonexistent id.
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
    post.topicType !== scope.topicType ||
    post.topicKey !== scope.topicKey
  ) {
    return undefined;
  }
  return { userId: post.userId };
}

/**
 * Toggle `actor`'s like on the post `postId` of the topic `scope`, for a
 * caller that has already decided who is liking (and so authenticated and
 * rate-limited them), validated `postId` as a UUID and checked that the
 * topic is one the liker may see. `postNotFound` when the post is not a live
 * post of that topic.
 *
 * The block check and the author's notification are for a member only — a
 * visitor has no name to notify with and cannot be blocked (see
 * `performEntityToggleLike` in `@/lib/db/like-actions`).
 */
export async function toggleTopicPostLikeForActor(
  actor: LikeActor,
  postId: string,
  scope: TopicPostScope
): Promise<ToggleLikeResult> {
  const post = await likeablePostAuthor(postId, scope);
  if (!post) return { error: 'postNotFound' };

  // Checked before toggling so a block rejects the like outright.
  if (actor.kind === 'user') {
    const blocked = await assertNotBlocked(actor.userId, post.userId);
    if (blocked) return blocked;
  }

  const { liked, likeCount } = await toggleLikeForTarget({
    actor,
    targetType: TOPIC_POST_LIKE_TARGET,
    targetId: postId,
  });

  // (createNotification no-ops when post.userId is null — anonymised author.)
  if (actor.kind === 'user' && liked && post.userId !== actor.userId) {
    createNotification({
      userId: post.userId,
      actorId: actor.userId,
      type: 'like',
      targetType: TOPIC_POST_LIKE_TARGET,
      targetId: postId,
      metadata: { topicType: scope.topicType, topicKey: scope.topicKey, postId },
    });
  }

  return { liked, likeCount };
}

/**
 * Set `userId`'s like on the post `postId` of the topic `scope` to `liked`.
 * Asking for the state the like is already in changes nothing, so a retried
 * request cannot undo itself; otherwise it is
 * {@link toggleTopicPostLikeForActor} for a member, with its block check and
 * notification. The caller has authenticated the member, charged the like
 * rate limit and checked their profile.
 */
export async function setTopicPostLikeForUser(
  userId: string,
  postId: string,
  scope: TopicPostScope,
  liked: boolean
): Promise<LikeState | { error: string }> {
  const post = await likeablePostAuthor(postId, scope);
  if (!post) return { error: 'postNotFound' };

  const current = await getLikeMeta(TOPIC_POST_LIKE_TARGET, postId, userId);
  if (current.likedByMe === liked) return { liked, likeCount: current.likeCount };

  return toggleTopicPostLikeForActor({ kind: 'user', userId }, postId, scope);
}
