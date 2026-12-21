'use server';

import { redirect } from 'next/navigation';

import { authenticateCheckBanAndRequireProfile } from '@/lib/auth';
import type { DbTx } from '@/lib/db/types';
import type { RateLimitConfig } from '@/lib/security/rate-limit';

import type { TopicType } from '../_lib/constants';
import type { ImageAttachResult } from '../_lib/image-attach-types';
import { insertPost } from '../_lib/insert-topic-post';

export type CreatePostState = {
  error?: string;
};

export type CreatePostParams = {
  locale: string;
  topicIdentifier: string;
  topicType: TopicType;
  topicKey: string;
  urlSegment: string;
  validateTopic: (identifier: string) => boolean | Promise<boolean>;
  invalidTopicError: string;
  rateLimit: RateLimitConfig;
  validateContent: (formData: FormData) => { error: string } | { content: string };
  afterInsert?: (tx: DbTx, postId: string) => Promise<void>;
  /**
   * Whether to insert a row into `feed_items` for this post. Defaults to `true`
   * for parity with the legacy behavior. 'chunk' comments pass `false` because
   * they are treated as reply-equivalent and should not surface in the home feed.
   */
  emitFeedItem?: boolean;
  /**
   * Override the post-creation redirect URL. The function receives the new
   * post ID and must return the absolute path to redirect to — including its
   * own `?toast=post_created` if the destination should confirm the create.
   * When omitted, the legacy
   * `/${locale}/topics/${urlSegment}/${topicIdentifier}/posts/${postId}`
   * URL is used, with `?toast=post_created` appended.
   */
  redirectPath?: (postId: string) => string;
  /**
   * Self-declared "this comment contains spoilers" flag, persisted to
   * `topic_posts.is_spoiler`. Surface today is `topic_type='position_puzzle'`
   * only — every other call site can omit this and the column defaults to
   * `false`. Wrappers that accept user input for this field should validate
   * the FormData value upstream and pass a strict boolean here.
   */
  isSpoiler?: boolean;
  /**
   * Optional ID of the topic's author. When provided, the author will receive
   * a notification about the new post (comment).
   */
  topicAuthorId?: string | null;
  formData: FormData;
};

export async function createPostBase(params: CreatePostParams): Promise<CreatePostState> {
  const result = await insertPost(params, authenticateCheckBanAndRequireProfile);
  if ('error' in result) {
    return { error: result.error };
  }

  // The author always lands directly on their post so they can verify it,
  // with the "created" toast confirming the create on arrival.
  const finalUrl = params.redirectPath
    ? params.redirectPath(result.postId)
    : `/${params.locale}/topics/${params.urlSegment}/${params.topicIdentifier}/posts/${result.postId}?toast=post_created`;
  redirect(finalUrl);
}

/**
 * Create-post entry point for the 2-step image-attachment flow.
 *
 * Mirrors `createPostBase` (same validation, rate-limit bucket, feed
 * item and notifications via the shared `insertPost` core) but returns the
 * new post id instead of redirecting, so the client can POST each selected
 * image to `/api/posts/[id]/images` after the post exists; the client then
 * refreshes the thread in place once uploads finish.
 */
export async function createPostForImageAttachBase(
  params: CreatePostParams
): Promise<ImageAttachResult> {
  const result = await insertPost(params, authenticateCheckBanAndRequireProfile);
  if ('error' in result) {
    return { error: result.error };
  }
  return { success: true, postId: result.postId };
}
