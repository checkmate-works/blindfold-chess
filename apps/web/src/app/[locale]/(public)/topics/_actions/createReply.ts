'use server';

import { redirect } from 'next/navigation';

import { authenticateGuardAndRequireProfile } from '@/lib/auth';
import type { DbTx } from '@/lib/db/types';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import type { TopicType } from '../_lib/constants';
import type { ImageAttachResult } from '../_lib/image-attach-types';
import { insertReply } from '../_lib/insert-topic-post';

export type CreateReplyState = {
  error?: string;
};

export type CreateReplyParams = {
  locale: string;
  topicIdentifier: string;
  postId: string;
  topicType: TopicType;
  topicKey: string;
  urlSegment: string;
  validateTopic: (identifier: string) => boolean | Promise<boolean>;
  /**
   * Override the post-creation redirect URL. Receives `(postId, replyId)` —
   * `postId` is the top-level post being replied to, `replyId` is the new
   * reply's id. When omitted, defaults to the legacy
   * `/${locale}/topics/${urlSegment}/${topicIdentifier}/posts/${postId}?toast=post_created` URL.
   */
  redirectPath?: (postId: string, replyId: string) => string;
  /**
   * Self-declared "this reply contains spoilers" flag, persisted to
   * `topic_posts.is_spoiler`. Surface today is `topic_type='position_puzzle'`
   * only — every other call site can omit this and the column defaults to
   * `false`. Wrappers that accept user input for this field should validate
   * the FormData value upstream and pass a strict boolean here.
   */
  isSpoiler?: boolean;
  /**
   * Optional hook fired inside the same transaction as the reply INSERT so
   * topic-specific extra rows (e.g. `post_game_pgn_attachments`,
   * `post_fen_attachments`) land atomically with the reply itself. Mirrors
   * the contract on `createPostBase`. Side effects that don't need atomicity
   * (notifications, activity log, revalidate) stay outside the transaction.
   */
  afterInsert?: (tx: DbTx, replyId: string) => Promise<void>;
  formData: FormData;
};

/** The web's reply author: the cookie session, with the reply rate limit charged. */
const authorizeReplyFromSession = () => authenticateGuardAndRequireProfile(RATE_LIMITS.createReply);

export async function createReplyBase(params: CreateReplyParams): Promise<CreateReplyState> {
  const result = await insertReply(params, authorizeReplyFromSession);
  if ('error' in result) {
    return { error: result.error };
  }

  redirect(
    params.redirectPath
      ? params.redirectPath(params.postId, result.replyId)
      : `/${params.locale}/topics/${params.urlSegment}/${params.topicIdentifier}/posts/${params.postId}?toast=post_created`
  );
}

/**
 * Create-reply entry point for the 2-step image-attachment flow.
 *
 * Mirrors `createReplyBase` (same permission checks, insert and
 * notification fan-out via the shared `insertReply` core) but returns
 * the new reply id instead of redirecting, so the client can POST each
 * selected image to `/api/posts/[id]/images` (keyed on the reply id).
 * The client's post-upload `router.refresh()` re-fetches the (dynamic)
 * thread page, which is what surfaces the new reply and its images.
 */
export async function createReplyForImageAttachBase(
  params: CreateReplyParams
): Promise<ImageAttachResult> {
  const result = await insertReply(params, authorizeReplyFromSession);
  if ('error' in result) {
    return { error: result.error };
  }

  return { success: true, postId: result.replyId };
}
