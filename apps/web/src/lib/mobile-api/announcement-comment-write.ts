/**
 * Announcement Comment Posting for the App (アプリからのお知らせコメント投稿)
 *
 * A member writes a comment, or a reply to one, under a public announcement
 * from the app (`POST /api/mobile/v1/announcements/[slug]/comments`). It is
 * the web's form without attachments: the same shared core
 * (`insertPost` / `insertReply`) runs, so the terms, the block between the
 * writer and the member answered, the reply permission, the length and
 * blocked-word rules, the rate limits, the feed and the notifications are
 * the web's to the letter. Only the author comes from the bearer token
 * instead of the cookie session.
 *
 * Text only: an attachment passes no content check and the app never shows
 * one, so it cannot attach one either.
 *
 * What other members see of it follows the read rules unchanged
 * (`announcement-comments.ts`): another member's app shows it once the
 * periodic text check has passed it; the writer sees their own at once.
 */
import type { MobileAnnouncementCommentRequest } from '@blindfold-chess/features/mobile-api';
import 'server-only';

import { isAnnouncementThreadVisibleTo } from '@/lib/db/announcement-comments';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { MODERATION_BLOCKED_ERROR } from '@/lib/moderation/blocked-error';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';
import { UUID_RE } from '@/lib/validations/uuid';

import { getAnnouncementPostParams } from '@/app/[locale]/(public)/announcements/[slug]/_lib/comment-topic';
import { insertPost, insertReply } from '@/app/[locale]/(public)/topics/_lib/insert-topic-post';

/** The body of the request, or `null` when it is not of that shape. */
export function readCommentRequest(body: unknown): MobileAnnouncementCommentRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { body: text, replyTo } = body as Record<string, unknown>;
  if (typeof text !== 'string') return null;
  if (replyTo === undefined || replyTo === null) return { body: text };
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
  return { body: text, replyTo: { threadId, commentId } };
}

/** A refusal as the route answers it: the app's error code and its HTTP status. */
export type CommentRefusal = { error: string; status: number };

/**
 * The shared core's error codes, renamed where the web's is a dictionary
 * key of its own (`moderation.*`), with the status each is sent with.
 */
const REFUSALS: Record<string, CommentRefusal> = {
  contentRequired: { error: 'contentRequired', status: 422 },
  contentTooLong: { error: 'contentTooLong', status: 422 },
  [OBJECTIONABLE_CONTENT_ERROR]: { error: 'inappropriateContent', status: 422 },
  [TERMS_ACCEPTANCE_REQUIRED_ERROR]: { error: 'termsAcceptanceRequired', status: 403 },
  [MODERATION_BLOCKED_ERROR]: { error: 'blocked', status: 403 },
  repliesDisabled: { error: 'repliesDisabled', status: 403 },
  followRequired: { error: 'followRequired', status: 403 },
  rateLimited: { error: 'rateLimited', status: 429 },
  // The comment answered is gone, or was never under this announcement.
  postNotFound: { error: 'commentNotFound', status: 404 },
  invalidPostId: { error: 'commentNotFound', status: 404 },
};

/** Any other code (the announcement unpublished meanwhile, a profile gone): */
const OTHER_REFUSAL: CommentRefusal = { error: 'notFound', status: 404 };

export function toCommentRefusal(code: string): CommentRefusal {
  return REFUSALS[code] ?? OTHER_REFUSAL;
}

/**
 * Writes the comment of `authorId` under `slug`. The caller has already
 * authenticated the author (not suspended, with a profile) and, for a reply,
 * charged the reply rate limit; a top-level comment is charged the post
 * rate limit here, after its text passed, as on the web.
 */
export async function createMobileAnnouncementComment(
  authorId: string,
  slug: string,
  locale: string,
  request: MobileAnnouncementCommentRequest
): Promise<{ id: string } | CommentRefusal> {
  const formData = new FormData();
  formData.set('content', request.body);
  // The web's form sends the same fixed value: a comment under an
  // announcement is open to every reply.
  formData.set('replyPermission', 'everyone');

  const validateTopic = (topicSlug: string) => isAnnouncementThreadVisibleTo(topicSlug, authorId);
  const authorize = async () => ({ user: { id: authorId } });
  const postParams = { ...getAnnouncementPostParams(locale, slug, formData), validateTopic };

  if (!request.replyTo) {
    const result = await insertPost(postParams, authorize);
    return 'error' in result ? toCommentRefusal(result.error) : { id: result.postId };
  }

  formData.set('replyToId', request.replyTo.commentId);
  const result = await insertReply(
    {
      locale,
      topicIdentifier: slug,
      postId: request.replyTo.threadId,
      topicType: postParams.topicType,
      topicKey: slug,
      urlSegment: postParams.urlSegment,
      validateTopic,
      formData,
    },
    authorize
  );
  return 'error' in result ? toCommentRefusal(result.error) : { id: result.replyId };
}
