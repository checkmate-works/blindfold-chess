import { cache } from 'react';

import { unstable_cache } from 'next/cache';

import { and, desc, eq, inArray, isNull } from 'drizzle-orm';
import type { SQL } from 'drizzle-orm';

import { TOPIC_POST_COUNTS_CACHE_TAG } from '@/lib/cache-tags';
import {
  PUBLIC_TOPIC_POST_COLUMNS,
  SOCIAL_AUTHOR_COLUMNS,
  db,
  presentableProfileJoinOn,
  profiles,
  topicPostRatings,
  topicPosts,
} from '@/lib/db';
import type { PublicTopicPost, TopicPostRating } from '@/lib/db';
import type { LikeMeta } from '@/lib/db/like-queries';
import { countRows } from '@/lib/db/list-query';
import { excludeBlockedAuthors } from '@/lib/moderation/block';
import type { SocialAuthorProfile } from '@/lib/users/author-profile';
import { UUID_RE } from '@/lib/validations/uuid';

import { buildProfilePostQuery } from '@/app/[locale]/(public)/topics/_lib/build-profile-post-query';
import { liveTopLevelPosts } from '@/app/[locale]/(public)/topics/_lib/post-filters';
import {
  attachPostMeta,
  attachProfilePostMeta,
} from '@/app/[locale]/(public)/topics/_lib/post-meta';
import { getPostCountByTopicType } from '@/app/[locale]/(public)/topics/_lib/queries';
import {
  normalizeRating,
  ratingSelect,
  sortPosts,
} from '@/app/[locale]/(public)/topics/_lib/shared';
import type {
  PostWithReplyMeta,
  ProfilePostWithReplyMeta,
  SortMode,
} from '@/app/[locale]/(public)/topics/_lib/shared';

import { getOpeningsByFirstMoveSquare } from './opening-master-queries';

// Re-export from opening-master-queries for backward compatibility
export {
  getOpeningBySlug,
  getOpenings,
  getOpeningsByFirstMoveSquare,
  getOpeningsAsTree,
  getOpeningsAsTreeByFirstMoveSquare,
  hasUserPostedForOpening,
  isValidOpening,
} from './opening-master-queries';
export type { OpeningWithChildren } from './opening-master-queries';

export type OpeningPostWithAuthor = PublicTopicPost & {
  author: SocialAuthorProfile | null;
  rating: Pick<TopicPostRating, 'preferenceRating' | 'proficiencyRating'> | null;
};

/**
 * Get top-level posts for a specific opening slug, with author and rating info.
 *
 * `viewerId` is the signed-in reader: their blocked counterparties' posts are
 * left out. The opening page paginates this list in memory, so its "community
 * thoughts" count follows the filtered list rather than drifting from it.
 */
async function getPostsForOpening(
  slug: string,
  viewerId?: string
): Promise<OpeningPostWithAuthor[]> {
  const results = await db
    .select({
      post: PUBLIC_TOPIC_POST_COLUMNS,
      author: SOCIAL_AUTHOR_COLUMNS,
      rating: ratingSelect,
    })
    .from(topicPosts)
    .leftJoin(profiles, presentableProfileJoinOn(topicPosts.userId))
    .leftJoin(topicPostRatings, eq(topicPosts.id, topicPostRatings.postId))
    .where(
      liveTopLevelPosts(
        'opening',
        eq(topicPosts.topicKey, slug),
        await excludeBlockedAuthors(topicPosts.userId, viewerId)
      )
    )
    .orderBy(desc(topicPosts.createdAt));

  return results.map((r) => ({
    ...r.post,
    author: r.author,
    rating: normalizeRating(r.rating),
  }));
}

export type OpeningPostWithReplyMeta = OpeningPostWithAuthor & {
  replyMeta: PostWithReplyMeta['replyMeta'];
  likeMeta: LikeMeta;
};

/**
 * Get a single opening post by ID, verifying it belongs to the given slug.
 *
 * Wrapped with `React.cache` so the metadata generator and the page
 * component dedupe to a single lookup per request on the post detail page.
 */

export const getOpeningPostById = cache(
  async (postId: string, slug: string): Promise<OpeningPostWithAuthor | null> => {
    // URL-supplied postId — reject non-UUID input before it reaches Postgres,
    // where `eq(topicPosts.id, "1")` would throw `invalid input syntax for type uuid`
    // and surface as a 500. Caller treats null as 404.
    if (!UUID_RE.test(postId)) {
      return null;
    }

    const results = await db
      .select({
        post: PUBLIC_TOPIC_POST_COLUMNS,
        author: SOCIAL_AUTHOR_COLUMNS,
        rating: ratingSelect,
      })
      .from(topicPosts)
      .leftJoin(profiles, presentableProfileJoinOn(topicPosts.userId))
      .leftJoin(topicPostRatings, eq(topicPosts.id, topicPostRatings.postId))
      .where(
        and(
          eq(topicPosts.id, postId),
          eq(topicPosts.topicType, 'opening'),
          eq(topicPosts.topicKey, slug),
          isNull(topicPosts.deletedAt)
        )
      )
      .limit(1);

    if (results.length === 0) {
      return null;
    }

    const r = results[0];
    return {
      ...r.post,
      author: r.author,
      rating: normalizeRating(r.rating),
    };
  }
);

/**
 * Get top-level posts for an opening with reply metadata, sorted by the given mode.
 */
export async function getOpeningPostsWithReplyMeta(
  slug: string,
  currentUserId?: string,
  sortBy: SortMode = 'new'
): Promise<OpeningPostWithReplyMeta[]> {
  const posts = await getPostsForOpening(slug, currentUserId);
  const postsWithMeta = await attachPostMeta(posts, currentUserId);

  // Merge rating data back onto the enriched posts
  const ratingMap = new Map(posts.map((p) => [p.id, p.rating]));

  const merged: OpeningPostWithReplyMeta[] = postsWithMeta.map((p) => ({
    ...p,
    rating: ratingMap.get(p.id) ?? null,
  }));

  return sortPosts(merged, sortBy);
}

/**
 * Resolve the slugs of every opening whose first move lands on `square`.
 * Shared by the first-move-square count and paginated-listing queries.
 * Read off the cached openings master rather than the table, so the filter
 * costs no pooled connection (see `getOpenings`).
 */
async function getOpeningSlugsByFirstMoveSquare(square: string): Promise<string[]> {
  return (await getOpeningsByFirstMoveSquare(square)).map((o) => o.slug);
}

/**
 * Get top-level opening posts (with profile-card meta), paginated. `extra`
 * narrows the set further (e.g. a first-move-square slug filter); pass
 * `undefined` for all openings — `and()` drops the undefined operand.
 */
async function getProfileOpeningPostsPaginated(
  extra: SQL | undefined,
  limit: number,
  offset: number,
  currentUserId?: string
): Promise<ProfilePostWithReplyMeta[]> {
  const results = await buildProfilePostQuery()
    .where(
      liveTopLevelPosts(
        'opening',
        extra,
        await excludeBlockedAuthors(topicPosts.userId, currentUserId)
      )
    )
    .orderBy(desc(topicPosts.createdAt))
    .limit(limit)
    .offset(offset);

  return attachProfilePostMeta(results, currentUserId);
}

/**
 * Get the count of top-level posts across all openings.
 */
export const getPostCountAcrossOpenings = (): Promise<number> => getPostCountByTopicType('opening');

/**
 * Get top-level posts across all openings with reply metadata, paginated.
 * Returns ProfilePostWithReplyMeta for use with TopicPostCard.
 */
export const getPostsAcrossOpeningsPaginated = (
  limit: number,
  offset: number,
  currentUserId?: string
): Promise<ProfilePostWithReplyMeta[]> =>
  getProfileOpeningPostsPaginated(undefined, limit, offset, currentUserId);

/**
 * Get the count of top-level posts across openings filtered by first move square.
 * Cached on the same tag, and for the same reason, as `getPostCountByTopicType`.
 */
export const getPostCountByFirstMoveSquare = unstable_cache(
  async (square: string): Promise<number> => {
    const slugs = await getOpeningSlugsByFirstMoveSquare(square);

    if (slugs.length === 0) return 0;

    return countRows(topicPosts, liveTopLevelPosts('opening', inArray(topicPosts.topicKey, slugs)));
  },
  ['opening-post-count-by-first-move-square'],
  { tags: [TOPIC_POST_COUNTS_CACHE_TAG], revalidate: 3600 }
);

/**
 * Get top-level posts across openings filtered by first move square, paginated.
 */
export async function getPostsByFirstMoveSquarePaginated(
  square: string,
  limit: number,
  offset: number,
  currentUserId?: string
): Promise<ProfilePostWithReplyMeta[]> {
  const slugs = await getOpeningSlugsByFirstMoveSquare(square);

  if (slugs.length === 0) return [];

  return getProfileOpeningPostsPaginated(
    inArray(topicPosts.topicKey, slugs),
    limit,
    offset,
    currentUserId
  );
}
