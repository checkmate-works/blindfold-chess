/**
 * Topic Post Writes for the App (アプリからのトピック投稿の作成・いいね)
 *
 * A new top-level post under a square or an opening, the like on one, and
 * the thread under one as the comment routes write to it. Creating runs the
 * web's own core (`insertPost`) with the parameters the web's Server Actions
 * for the same topic pass it (`SQUARE_TOPIC`, `OPENING_TOPIC`, the opening's
 * content rule, rating rows and per-opening limit), so the terms, the
 * length and blocked-word rules, the rate limits, the feed item and the
 * followers' notifications are the web's to the letter.
 *
 * What differs from the web's form is what the app sends: text only (no
 * attachment, as for a comment), and the reply permission the member chose.
 * The web's form always sends `everyone`; the core has always taken the
 * three values, and the web applies whichever a post carries when someone
 * replies.
 *
 * Editing and deleting a post are a comment's (`editMobileTopicComment`,
 * `deleteMobileTopicComment`): a post is a `topic_posts` row like any other.
 * As on the web, an edit changes the text only, never the rating or the
 * reply permission.
 */
import {
  MOBILE_REPLY_PERMISSIONS,
  type MobileTopicPostRequest,
} from '@blindfold-chess/features/mobile-api';
import 'server-only';

import type { LikeState } from '@/lib/db/like-actions';
import { RATE_LIMITS, createOpeningPostRateLimit } from '@/lib/security/rate-limit';
import { setTopicPostLikeForUser } from '@/lib/topic-posts/topic-post-writes';
import { validateContent } from '@/lib/validations/content';

import type { CreatePostParams } from '@/app/[locale]/(public)/topics/_actions/createPost';
import { insertPost } from '@/app/[locale]/(public)/topics/_lib/insert-topic-post';
import {
  insertOpeningPostRatings,
  validateOpeningPostContent,
} from '@/app/[locale]/(public)/topics/openings/_lib/opening-post-input';
import { OPENING_TOPIC } from '@/app/[locale]/(public)/topics/openings/_lib/wrapper-config';
import { SQUARE_TOPIC } from '@/app/[locale]/(public)/topics/squares/_lib/wrapper-config';

import {
  type CommentRefusal,
  type MobileWritableTopic,
  toCommentRefusal,
} from './topic-comment-write';
import { type MobilePostTopic, isMobileTopicPostShown } from './topic-posts';

function isRatingValue(value: unknown): value is number | null | undefined {
  return (
    value === undefined ||
    value === null ||
    (typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 5)
  );
}

/** The body of a create request, or `null` when it is not of that shape. */
export function readTopicPostRequest(body: unknown): MobileTopicPostRequest | null {
  if (typeof body !== 'object' || body === null) return null;
  const { body: text, replyPermission, rating } = body as Record<string, unknown>;
  if (typeof text !== 'string') return null;
  const permission = MOBILE_REPLY_PERMISSIONS.find((known) => known === replyPermission);
  if (!permission) return null;
  if (rating === undefined || rating === null) return { body: text, replyPermission: permission };
  if (typeof rating !== 'object') return null;
  const { preference, proficiency } = rating as Record<string, unknown>;
  if (!isRatingValue(preference) || !isRatingValue(proficiency)) return null;
  return {
    body: text,
    replyPermission: permission,
    rating: { preference: preference ?? null, proficiency: proficiency ?? null },
  };
}

/**
 * The web's parameters for a new post on `topic`, without its form: what
 * `createSquarePostWithAttachment` and `createOpeningPostWithAttachment`
 * pass, less the attachment. `formData` is the one the opening's rating rows
 * are read from after the insert.
 */
function postParams(
  topic: MobilePostTopic,
  locale: string,
  formData: FormData
): Omit<CreatePostParams, 'formData'> {
  const key = topic.topicKey;
  if (topic.kind === 'squares') {
    return {
      locale,
      topicIdentifier: key,
      ...SQUARE_TOPIC,
      topicKey: key,
      invalidTopicError: 'Invalid square',
      rateLimit: RATE_LIMITS.createPost,
      validateContent,
    };
  }
  return {
    locale,
    topicIdentifier: key,
    ...OPENING_TOPIC,
    topicKey: key,
    invalidTopicError: 'invalidOpening',
    rateLimit: createOpeningPostRateLimit(key),
    // The app attaches nothing, so the field the web's rule reads an
    // attachment from is never set and only a rating can stand in for text.
    validateContent: (fd) => validateOpeningPostContent(fd, 'attachment'),
    afterInsert: (tx, postId) => insertOpeningPostRatings(tx, postId, formData),
  };
}

/** The refusals a post has beyond a comment's. */
const POST_REFUSALS: Record<string, CommentRefusal> = {
  contentOrRatingRequired: { error: 'contentOrRatingRequired', status: 422 },
  invalidReplyPermission: { error: 'invalidInput', status: 400 },
};

function toPostRefusal(code: string): CommentRefusal {
  return POST_REFUSALS[code] ?? toCommentRefusal(code);
}

/**
 * Writes the post of `authorId` on `topic`. The caller has already
 * authenticated the author (not suspended, with a profile); the topic's
 * post limit is charged by the core after the text passed, as on the web.
 * A rating is stored for an opening only.
 */
export async function createMobileTopicPost(
  authorId: string,
  topic: MobilePostTopic,
  locale: string,
  request: MobileTopicPostRequest
): Promise<{ id: string } | CommentRefusal> {
  const formData = new FormData();
  formData.set('content', request.body);
  formData.set('replyPermission', request.replyPermission);
  if (topic.kind === 'openings') {
    const { preference, proficiency } = request.rating ?? {};
    if (typeof preference === 'number') formData.set('preferenceRating', String(preference));
    if (typeof proficiency === 'number') formData.set('proficiencyRating', String(proficiency));
  }

  const result = await insertPost(
    { ...postParams(topic, locale, formData), formData },
    async () => ({
      user: { id: authorId },
    })
  );
  return 'error' in result ? toPostRefusal(result.error) : { id: result.postId };
}

/**
 * The thread under the post `postId` of `topic` as the comment routes write
 * to it (`topicCommentsRoutes` and its two siblings): every comment is a
 * reply in that thread. The caller has checked that the post is one the
 * member is shown. `replyPermission` is the type's and is not read for a
 * thread: a reply carries none, and the post's own decides who may reply.
 */
export function topicPostThread(
  topic: MobilePostTopic,
  locale: string,
  postId: string
): MobileWritableTopic {
  return {
    ...postParams(topic, locale, new FormData()),
    replyPermission: 'everyone',
    threadRootId: postId,
  };
}

/**
 * Sets `userId`'s like on the post `postId` of `topic` to `liked`, or
 * answers `notFound` for a post its page would not show them. The caller
 * has authenticated the member and charged the like rate limit
 * (`authorizeLiker`); the result is one `likeToggleResponse` answers.
 */
export async function setMobileTopicPostLike(
  userId: string,
  topic: MobilePostTopic,
  postId: string,
  liked: boolean
): Promise<LikeState | { error: string }> {
  if (!(await isMobileTopicPostShown(userId, topic, postId))) return { error: 'notFound' };
  const result = await setTopicPostLikeForUser(userId, postId, topic, liked);
  if ('error' in result && result.error === 'postNotFound') return { error: 'notFound' };
  return result;
}
