/**
 * Topic Post Insert (投稿・返信の作成コア) — the validate / insert / notify
 * body every create-post and create-reply path shares.
 *
 * @description
 * The cores take the author from an {@link AuthorizeTopicPostAuthor}
 * callback instead of reading the cookie session themselves, so the web's
 * Server Actions (cookie session) and the app's routes (bearer token,
 * `/api/mobile/v1/announcements/[slug]/comments`) run one body and cannot
 * drift on terms, blocks, reply permissions, content rules, rate limits,
 * feed items or notifications.
 *
 * They live outside a `'use server'` file on purpose: every export of such a
 * file is an action a browser can call with arguments of its choosing, and
 * an author handed in as an argument would let it post as anyone. Only the
 * wrappers that authenticate first (`createPost.ts`, `createReply.ts`, the
 * mobile route) call them.
 */
import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';
import 'server-only';

import { notifyAdminsOfAnnouncementComment } from '@/lib/admin-notifications/announcement-comment';
import { expireTopicPostCounts } from '@/lib/cache-expire';
import { db, feedItems, topicPosts } from '@/lib/db';
import { ANNOUNCEMENT_COMMENT_TOPIC } from '@/lib/db/announcement-comments';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { assertNotBlocked } from '@/lib/moderation/block';
import {
  createNotification,
  notifyFollowersOfNewPost,
  notifyTopicAuthorOfNewComment,
} from '@/lib/notifications/notification';
import { checkRateLimit } from '@/lib/security/rate-limit';
import { validateContent } from '@/lib/validations/content';
import { UUID_RE, validateUUID } from '@/lib/validations/uuid';

import type { CreatePostParams } from '../_actions/createPost';
import type { CreateReplyParams } from '../_actions/createReply';
import { VALID_REPLY_PERMISSIONS, announcesPostToFollowers } from './constants';
import { enforceReplyPermission } from './permissions';
import { planReplyNotifications } from './reply-notifications';
import { resolveReplyTarget } from './reply-resolution';

/**
 * Who is writing: the signed-in, not suspended member with a profile, or the
 * error code that refuses them (`signInRequired`, `banned`,
 * `profileRequired`, `rateLimited`). Called after the topic was validated
 * and before anything else is read or written.
 */
export type AuthorizeTopicPostAuthor = () => Promise<{ user: { id: string } } | { error: string }>;

/**
 * Shared insert/notify core for every create-post path.
 *
 * Returns the new post id instead of redirecting, so the redirecting wrapper
 * (`createPostBase`), the 2-step image-attach wrapper
 * (`createPostForImageAttachBase`) and the app's comment route share one
 * body. This keeps feed-item emission and notifications from drifting
 * between them.
 */
export async function insertPost(
  params: CreatePostParams,
  authorize: AuthorizeTopicPostAuthor
): Promise<{ error: string } | { ok: true; postId: string }> {
  const {
    locale,
    topicIdentifier,
    topicType,
    topicKey,
    validateTopic,
    invalidTopicError,
    rateLimit,
    validateContent,
    afterInsert,
    emitFeedItem,
    isSpoiler,
    topicAuthorId,
    formData,
  } = params;

  assertSupportedLocale(locale);

  const shouldEmitFeedItem = emitFeedItem ?? true;

  if (!(await validateTopic(topicIdentifier))) {
    return { error: invalidTopicError };
  }

  const guardResult = await authorize();
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  // A post is text other members read, so it needs acceptance of the
  // current terms. Checked before any other validation or write, and here
  // in the shared core so every create-post wrapper (plain, image, PGN,
  // FEN, embed, the app) is covered.
  const termsError = await requireCurrentTermsAcceptance(user.id);
  if (termsError) return termsError;

  // Commenting on someone's content (topicAuthorId set) is a user→user write;
  // once either party has blocked the other, reject it.
  const blocked = await assertNotBlocked(user.id, topicAuthorId);
  if (blocked) return blocked;

  const contentResult = validateContent(formData);
  if ('error' in contentResult) {
    return { error: contentResult.error };
  }

  const replyPermissionRaw = formData.get('replyPermission');
  const replyPermission =
    typeof replyPermissionRaw === 'string' &&
    (VALID_REPLY_PERMISSIONS as readonly string[]).includes(replyPermissionRaw)
      ? replyPermissionRaw
      : null;

  if (!replyPermission) {
    return { error: 'invalidReplyPermission' };
  }

  const rateLimitResult = await checkRateLimit(user.id, rateLimit);
  if ('error' in rateLimitResult) {
    return { error: rateLimitResult.error };
  }

  const inserted = await db.transaction(async (tx) => {
    const [post] = await tx
      .insert(topicPosts)
      .values({
        userId: user.id,
        topicType,
        topicKey,
        content: contentResult.content,
        replyPermission,
        ...(isSpoiler !== undefined ? { isSpoiler } : {}),
      })
      .returning({ id: topicPosts.id });

    if (shouldEmitFeedItem) {
      await tx.insert(feedItems).values({
        entityType: 'topic_post',
        entityId: post.id,
        actorId: user.id,
        metadata: { topicType, topicKey },
      });
    }

    if (afterInsert) {
      await afterInsert(tx, post.id);
    }

    if (topicType === ANNOUNCEMENT_COMMENT_TOPIC) {
      await notifyAdminsOfAnnouncementComment(tx, user.id);
    }

    return post;
  });

  // The topic index pages paginate against cached top-level COUNTs; expire
  // them now so the author's next index load agrees with the list beside
  // it. Outside the transaction because revalidation observes the commit.
  expireTopicPostCounts();

  if (announcesPostToFollowers({ topicType, actorId: user.id, topicAuthorId })) {
    notifyFollowersOfNewPost({
      actorId: user.id,
      postId: inserted.id,
      topicType,
      topicKey,
    });
  }

  // Only paths that supply a topic author notify them — and a null id (the
  // author was anonymised: account purged) is likewise skipped, since the
  // guard treats it as "no author to notify". Self-notification is dropped
  // inside notifyTopicAuthorOfNewComment.
  if (topicAuthorId) {
    notifyTopicAuthorOfNewComment({
      authorId: topicAuthorId,
      actorId: user.id,
      postId: inserted.id,
      topicType,
      topicKey,
    });
  }

  return { ok: true, postId: inserted.id };
}

/**
 * Shared validate/permission/insert/notify core for every create-reply
 * path. Returns the new reply id instead of redirecting so the redirecting
 * wrapper (`createReplyBase`), the 2-step image-attach wrapper
 * (`createReplyForImageAttachBase`) and the app's comment route share one
 * body and cannot drift on permission checks or notification fan-out.
 *
 * `authorize` charges the reply rate limit itself: unlike a post, a reply is
 * counted before its content is validated.
 */
export async function insertReply(
  params: CreateReplyParams,
  authorize: AuthorizeTopicPostAuthor
): Promise<{ error: string } | { ok: true; replyId: string }> {
  const {
    locale,
    topicIdentifier,
    postId,
    topicType,
    topicKey,
    validateTopic,
    isSpoiler,
    afterInsert,
    formData,
  } = params;

  assertSupportedLocale(locale);

  if (!(await validateTopic(topicIdentifier))) {
    return { error: `Invalid ${topicType}` };
  }

  const uuidError = validateUUID(postId, 'postId');
  if (uuidError) return uuidError;

  // replyToId: the specific post/reply being replied to.
  // When replying to a reply, this differs from postId (the top-level post from the URL).
  // When absent or equal to postId, this is a direct reply to the top-level post.
  const replyToId = formData.get('replyToId');
  const targetId =
    replyToId && typeof replyToId === 'string' && UUID_RE.test(replyToId) ? replyToId : postId;

  const guardResult = await authorize();
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  // A reply is text other members read, so it needs acceptance of the
  // current terms. Checked before any other validation or write, and here
  // in the shared core so every create-reply wrapper is covered.
  const termsError = await requireCurrentTermsAcceptance(user.id);
  if (termsError) return termsError;

  // Determine parentId, rootPostId, and which post governs reply permission.
  const targetResult = await resolveReplyTarget(targetId, postId, { topicType, topicKey });
  if ('error' in targetResult) {
    return targetResult;
  }
  const { parentId, rootPostId, permissionPost, notifyUserId } = targetResult;

  // Once either party has blocked the other, the blocked user may not reply to
  // the other's post.
  const blocked = await assertNotBlocked(user.id, notifyUserId);
  if (blocked) return blocked;

  const permissionError = await enforceReplyPermission(permissionPost, user.id);
  if (permissionError) {
    return permissionError;
  }

  const contentResult = validateContent(formData);
  if ('error' in contentResult) {
    return { error: contentResult.error };
  }
  const { content } = contentResult;

  const inserted = await db.transaction(async (tx) => {
    const [reply] = await tx
      .insert(topicPosts)
      .values({
        userId: user.id,
        topicType,
        topicKey,
        parentId,
        rootPostId,
        content,
        ...(isSpoiler !== undefined ? { isSpoiler } : {}),
      })
      .returning({ id: topicPosts.id });

    if (afterInsert) {
      await afterInsert(tx, reply.id);
    }

    if (topicType === ANNOUNCEMENT_COMMENT_TOPIC) {
      await notifyAdminsOfAnnouncementComment(tx, user.id);
    }

    return reply;
  });

  const notifications = planReplyNotifications({
    topicType,
    actorId: user.id,
    parentId,
    rootPostId,
    notifyUserId,
    rootPostAuthorId: permissionPost.userId,
  });
  for (const { userId, type } of notifications) {
    createNotification({
      userId,
      actorId: user.id,
      type,
      targetType: 'topic_post',
      targetId: postId,
      metadata: { topicType, topicKey, postId, replyId: inserted.id },
    });
  }

  return { ok: true, replyId: inserted.id };
}
