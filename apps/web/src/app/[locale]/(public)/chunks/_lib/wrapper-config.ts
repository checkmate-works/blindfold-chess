import { getChunkBySlug } from '@/lib/chunks/queries';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { validateContent } from '@/lib/validations/content';

import type { CreatePostParams } from '@/app/[locale]/(public)/topics/_actions/createPost';

import { buildChunkCommentHref } from './chunk-paths';

/**
 * Static identity for the chunk comment surface, shared by every create-post
 * and create-reply Server Action wrapper so the topicType / urlSegment /
 * topic validator live in exactly one place (a typo'd urlSegment would
 * otherwise be a latent per-wrapper bug). Post wrappers additionally pass
 * `invalidTopicError` inline, since the reply bases do not accept it.
 *
 * `urlSegment` is unused by the wrappers that supply their own
 * `redirectPath`, but it is still part of the identity: the deletePost and
 * activity-log paths derive their URL from `chunk → 'chunks'`, and keeping
 * the mapping here is what makes those agree with the post wrappers.
 *
 * `validateTopic` re-reads the chunk rather than closing over one a wrapper
 * already fetched. `getChunkBySlug` is React.cache-wrapped, so the second
 * read is a cache hit within the same request and costs no extra query.
 */
export const CHUNK_TOPIC = {
  topicType: 'chunk',
  urlSegment: 'chunks',
  validateTopic: async (slug: string) => (await getChunkBySlug(slug)) !== null,
} as const;

/**
 * The topic spec every chunk create-post Server Action hands to its base:
 * the chunk identity, the post rate limit and content validator, and the
 * chunk's author as the notification recipient. Chunk comments are
 * reply-equivalent, so none of them emits a feed item.
 *
 * The chunk is read only for `topicAuthorId`; the existence check is
 * `CHUNK_TOPIC`'s. `userId` may be null (orphaned author) — the notification
 * no-ops then.
 */
export async function getChunkPostParams(
  locale: string,
  slug: string,
  formData: FormData
): Promise<CreatePostParams> {
  const chunk = await getChunkBySlug(slug);

  return {
    locale,
    topicIdentifier: slug,
    ...CHUNK_TOPIC,
    topicKey: slug,
    invalidTopicError: 'Invalid chunk',
    rateLimit: RATE_LIMITS.createPost,
    validateContent,
    emitFeedItem: false,
    topicAuthorId: chunk?.userId,
    formData,
  };
}

/**
 * Where a create-post action sends the author once the post exists: the new
 * comment's permalink on the chunk page, with the "post created" toast.
 */
export function chunkPostCreatedRedirect(locale: string, slug: string) {
  return (postId: string): string =>
    buildChunkCommentHref(slug, postId, { locale, toast: 'post_created' });
}
