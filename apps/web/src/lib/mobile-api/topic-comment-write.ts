/**
 * Topic Comment Writes for the App (アプリからのトピックコメント投稿・編集・削除・いいね)
 *
 * What a member writes to a topic's thread from the app: a comment or a
 * reply, an edit or a deletion of their own, and a like. Each is the web's
 * own core with the author taken from the bearer token instead of the
 * cookie session:
 *
 * - creating runs `insertPost` / `insertReply`, so the terms, the block
 *   between the writer and the member answered, the reply permission, the
 *   length and blocked-word rules, the rate limits, the feed and the
 *   notifications are the web's to the letter;
 * - editing, deleting and liking run `@/lib/topic-posts/topic-post-writes`.
 *
 * Text only: the app cannot attach anything, since no content check reads
 * an attachment (what it may *read* of one is `post-attachments.ts`).
 *
 * What other members see of a comment follows the read rules unchanged
 * (`topic-comments.ts`): another member's app shows it once the periodic
 * text check has passed its current text; the writer sees their own at once.
 *
 * A topic is handed in as a {@link MobileWritableTopic}, which each kind of
 * topic builds for itself (`announcementWritableTopic` here; a chunk or a
 * square builds its own from the web's `get…PostParams`), so that this
 * module never decides whether a topic may be written to.
 */
import type {
  MobileReplyPermission,
  MobileTopicCommentEditRequest,
  MobileTopicCommentRequest,
} from '@blindfold-chess/features/mobile-api';
import 'server-only';

import type { LikeState } from '@/lib/db/like-actions';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { MODERATION_BLOCKED_ERROR } from '@/lib/moderation/blocked-error';
import { RATE_LIMITS, checkRateLimit } from '@/lib/security/rate-limit';
import {
  deleteTopicPostForUser,
  editTopicPostForUser,
  setTopicPostLikeForUser,
} from '@/lib/topic-posts/topic-post-writes';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';
import { UUID_RE } from '@/lib/validations/uuid';

import type { CreatePostParams } from '@/app/[locale]/(public)/topics/_actions/createPost';
import { insertPost, insertReply } from '@/app/[locale]/(public)/topics/_lib/insert-topic-post';

import { BLOCKED_REFUSAL, TERMS_REFUSAL } from './guard-refusals';
import { type MobileCommentTopic, isMobileTopicCommentShown } from './topic-comments';

/**
 * A topic as the write paths need it: the web's own parameters for a new
 * top-level post on it, built for the member who writes (`validateTopic`
 * answers for that member, not for a cookie session), plus the web's fixed
 * reply permission for the surface. `formData` is filled in here.
 */
export type MobileWritableTopic = Omit<CreatePostParams, 'formData'> & {
  /** What the web's form for this surface sends as `replyPermission`. */
  replyPermission: MobileReplyPermission;
  /**
   * Set when the thread is the replies under one top-level post of the topic
   * (`MobileCommentTopic.threadRootId`): every comment written to it is then
   * a reply in that post's thread, never a new top-level post. The topic's
   * resolver has already checked that the post is one the member is shown.
   */
  threadRootId?: string;
  /**
   * The topic's comments may give a solution away, so the writer's spoiler
   * mark is stored. Unset, the mark a request carries is ignored, as the web
   * shows its checkbox under a puzzle only.
   */
  hasSpoilers?: true;
};

/** The thread a {@link MobileWritableTopic} writes to. */
export function commentTopicOf(topic: MobileWritableTopic): MobileCommentTopic {
  return {
    topicType: topic.topicType,
    topicKey: topic.topicKey,
    ...(topic.threadRootId !== undefined ? { threadRootId: topic.threadRootId } : {}),
  };
}

/** The spoiler mark of a request, left out unless it is a boolean. */
function readSpoiler(spoiler: unknown): { spoiler?: boolean } {
  return typeof spoiler === 'boolean' ? { spoiler } : {};
}

/** The body of a create request, or `null` when it is not of that shape. */
export function readCommentRequest(body: unknown): MobileTopicCommentRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { body: text, replyTo, spoiler } = body as Record<string, unknown>;
  if (typeof text !== 'string') return null;
  if (replyTo === undefined || replyTo === null) return { body: text, ...readSpoiler(spoiler) };
  if (typeof replyTo !== 'object') return null;
  const { threadId, commentId } = replyTo as Record<string, unknown>;
  if (
    typeof threadId !== 'string' ||
    typeof commentId !== 'string' ||
    !UUID_RE.test(threadId) ||
    !UUID_RE.test(commentId)
  ) {
    return null;
  }
  return { body: text, replyTo: { threadId, commentId }, ...readSpoiler(spoiler) };
}

/** The body of an edit request, or `null` when it is not of that shape. */
export function readCommentEditRequest(body: unknown): MobileTopicCommentEditRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { body: text, spoiler } = body as Record<string, unknown>;
  return typeof text === 'string' ? { body: text, ...readSpoiler(spoiler) } : null;
}

/** A refusal as the route answers it: the app's error code and its HTTP status. */
export type CommentRefusal = { error: string; status: number };

/**
 * The shared cores' error codes, renamed where the web's is a dictionary
 * key of its own (`moderation.*`), with the status each is sent with.
 */
const REFUSALS: Record<string, CommentRefusal> = {
  contentRequired: { error: 'contentRequired', status: 422 },
  contentTooLong: { error: 'contentTooLong', status: 422 },
  [OBJECTIONABLE_CONTENT_ERROR]: { error: 'inappropriateContent', status: 422 },
  [TERMS_ACCEPTANCE_REQUIRED_ERROR]: TERMS_REFUSAL,
  [MODERATION_BLOCKED_ERROR]: BLOCKED_REFUSAL,
  repliesDisabled: { error: 'repliesDisabled', status: 403 },
  followRequired: { error: 'followRequired', status: 403 },
  rateLimited: { error: 'rateLimited', status: 429 },
  // The comment answered, edited, deleted or liked is gone, was never in
  // this topic, or is someone else's: one answer for all, so the app cannot
  // learn that a comment it was not shown exists.
  postNotFound: { error: 'commentNotFound', status: 404 },
  invalidPostId: { error: 'commentNotFound', status: 404 },
  notFound: { error: 'commentNotFound', status: 404 },
  unauthorized: { error: 'commentNotFound', status: 404 },
  alreadyDeleted: { error: 'commentNotFound', status: 404 },
};

/** Any other code (the topic gone meanwhile, a profile gone): */
const OTHER_REFUSAL: CommentRefusal = { error: 'notFound', status: 404 };

export function toCommentRefusal(code: string): CommentRefusal {
  return REFUSALS[code] ?? OTHER_REFUSAL;
}

/**
 * Writes the comment of `authorId` on `topic`. The caller has already
 * authenticated the author (not suspended, with a profile) and, for a reply,
 * charged the reply rate limit; a top-level comment is charged the topic's
 * post rate limit here, after its text passed, as on the web.
 *
 * A reply is refused as `commentNotFound` unless the comment it answers is
 * one the app's list sends this member: the web's core would accept any live
 * comment of the thread, including one the app hides (unchecked, by a member
 * in a block relationship, reported by the writer).
 */
export async function createMobileTopicComment(
  authorId: string,
  topic: MobileWritableTopic,
  request: MobileTopicCommentRequest
): Promise<{ id: string } | CommentRefusal> {
  const formData = new FormData();
  formData.set('content', request.body);
  formData.set('replyPermission', topic.replyPermission);

  const authorize = async () => ({ user: { id: authorId } });
  const {
    replyPermission: _replyPermission,
    threadRootId,
    hasSpoilers = false,
    ...postParams
  } = topic;
  const spoiler = hasSpoilers ? { isSpoiler: request.spoiler === true } : {};

  if (!request.replyTo && threadRootId === undefined) {
    const result = await insertPost({ ...postParams, ...spoiler, formData }, authorize);
    return 'error' in result ? toCommentRefusal(result.error) : { id: result.postId };
  }

  // In a post's thread a comment with no `replyTo` answers the post itself,
  // which the resolver has checked is shown; the route charged no reply
  // limit for it (it saw no `replyTo`), so it is charged here.
  if (request.replyTo) {
    const answered = request.replyTo.commentId;
    if (!(await isMobileTopicCommentShown(authorId, commentTopicOf(topic), answered))) {
      return toCommentRefusal('postNotFound');
    }
    formData.set('replyToId', answered);
  } else {
    const limited = await checkRateLimit(authorId, RATE_LIMITS.createReply);
    if ('error' in limited) return toCommentRefusal(limited.error);
  }

  const result = await insertReply(
    {
      locale: topic.locale,
      topicIdentifier: topic.topicIdentifier,
      // The web's `postId` is the top-level post of the thread. In a post's
      // thread that is the post, whatever the app calls the thread (its
      // `threadId` there is a direct reply, the top of what it draws).
      postId: threadRootId ?? request.replyTo?.threadId ?? '',
      topicType: topic.topicType,
      topicKey: topic.topicKey,
      urlSegment: topic.urlSegment,
      validateTopic: topic.validateTopic,
      ...spoiler,
      formData,
    },
    authorize
  );
  return 'error' in result ? toCommentRefusal(result.error) : { id: result.replyId };
}

/**
 * Replaces the text of `authorId`'s own comment `commentId` of `topic`. The
 * caller has authenticated the author and charged the edit rate limit. The
 * edited comment is unchecked again, so other members' apps drop it until
 * the periodic text check passes the new text.
 */
export async function editMobileTopicComment(
  authorId: string,
  topic: MobileCommentTopic,
  commentId: string,
  request: MobileTopicCommentEditRequest
): Promise<{ success: true } | CommentRefusal> {
  if (!UUID_RE.test(commentId)) return toCommentRefusal('invalidPostId');
  const result = await editTopicPostForUser(
    authorId,
    commentId,
    // The mark stays as it is when the request carries none, and
    // `editTopicPostForUser` changes it on a puzzle's comment only.
    {
      content: request.body,
      ...(request.spoiler !== undefined ? { isSpoilerChecked: request.spoiler } : {}),
    },
    topic
  );
  return 'error' in result ? toCommentRefusal(result.error) : { success: true };
}

/**
 * Deletes `authorId`'s own comment `commentId` of `topic` (a soft delete,
 * as on the web). The caller has authenticated the author and charged the
 * delete rate limit.
 */
export async function deleteMobileTopicComment(
  authorId: string,
  topic: MobileCommentTopic,
  commentId: string
): Promise<{ success: true } | CommentRefusal> {
  if (!UUID_RE.test(commentId)) return toCommentRefusal('invalidPostId');
  const result = await deleteTopicPostForUser(authorId, commentId, topic);
  return 'error' in result ? toCommentRefusal(result.error) : { success: true };
}

/**
 * Sets `userId`'s like on the comment `commentId` of `topic` to `liked`, or
 * answers `notFound` for a comment the app's list would not send them: a
 * comment is liked from the app only where it is shown. The caller has
 * authenticated the member and charged the like rate limit
 * (`authorizeLiker`); the result is one `likeToggleResponse` answers.
 */
export async function setMobileTopicCommentLike(
  userId: string,
  topic: MobileCommentTopic,
  commentId: string,
  liked: boolean
): Promise<LikeState | { error: string }> {
  if (!(await isMobileTopicCommentShown(userId, topic, commentId))) return { error: 'notFound' };
  const result = await setTopicPostLikeForUser(userId, commentId, topic, liked);
  if ('error' in result && result.error === 'postNotFound') return { error: 'notFound' };
  return result;
}
