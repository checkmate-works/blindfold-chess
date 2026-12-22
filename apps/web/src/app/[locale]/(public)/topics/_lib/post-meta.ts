import { and, count, desc, inArray, isNull, max } from 'drizzle-orm';

import {
  AUTHOR_PROFILE_COLUMNS,
  db,
  presentableProfileJoinOn,
  profiles,
  topicPosts,
} from '@/lib/db';
import type { PublicTopicPost, TopicPostRating } from '@/lib/db';
import { EMPTY_LIKE_META, getLikeMetaMap } from '@/lib/db/like-queries';
import type { SocialAuthorProfile } from '@/lib/users/author-profile';

import type { PostWithReplyMeta, ProfilePostWithReplyMeta, TopicPostWithAuthor } from './shared';
import { groupUniqueRepliers } from './unique-repliers';

/**
 * Attach post metadata (reply counts, replier avatars, like counts) to posts.
 * Uses batch queries to avoid N+1.
 * Topic-generic: works on any postIds regardless of topicType.
 */
export async function attachPostMeta(
  posts: TopicPostWithAuthor[],
  currentUserId?: string
): Promise<PostWithReplyMeta[]> {
  if (posts.length === 0) {
    return [];
  }

  const postIds = posts.map((p) => p.id);

  // Batch queries 1–4 have no interdependencies; run them in parallel.
  const [replyStats, repliesWithAuthors, likeMetaMap] = await Promise.all([
    // Batch query 1: reply counts and latest reply timestamp per root post.
    // Uses rootPostId so all replies in a flat thread (including reply-to-reply)
    // are counted under the top-level post.
    db
      .select({
        rootPostId: topicPosts.rootPostId,
        replyCount: count(),
        latestReplyAt: max(topicPosts.createdAt),
      })
      .from(topicPosts)
      .where(and(inArray(topicPosts.rootPostId, postIds), isNull(topicPosts.deletedAt)))
      .groupBy(topicPosts.rootPostId),
    // Batch query 2: replies with author info for replier display (grouped by rootPostId)
    db
      .select({
        rootPostId: topicPosts.rootPostId,
        userId: topicPosts.userId,
        ...AUTHOR_PROFILE_COLUMNS,
        createdAt: topicPosts.createdAt,
      })
      .from(topicPosts)
      .leftJoin(profiles, presentableProfileJoinOn(topicPosts.userId))
      .where(and(inArray(topicPosts.rootPostId, postIds), isNull(topicPosts.deletedAt)))
      .orderBy(desc(topicPosts.createdAt)),
    // Batch queries 3 and 4: like counts and liked-by-me per post.
    getLikeMetaMap('topic_post', postIds, currentUserId),
  ]);

  // Build lookup maps
  const statsMap = new Map(
    replyStats.map((r) => [
      r.rootPostId,
      { replyCount: r.replyCount, latestReplyAt: r.latestReplyAt },
    ])
  );

  const uniqueRepliersByPost = groupUniqueRepliers(repliesWithAuthors);

  /** Avatars shown before the "+N" overflow takes over. */
  const REPLIER_PREVIEW_LIMIT = 3;

  return posts.map((post) => {
    const stats = statsMap.get(post.id);
    return {
      ...post,
      replyMeta: {
        replyCount: stats?.replyCount ?? 0,
        latestReplyAt: stats?.latestReplyAt ?? null,
        repliers: (uniqueRepliersByPost.get(post.id) ?? []).slice(0, REPLIER_PREVIEW_LIMIT),
        uniqueReplierCount: uniqueRepliersByPost.get(post.id)?.length ?? 0,
      },
      likeMeta: likeMetaMap.get(post.id) ?? EMPTY_LIKE_META,
    };
  });
}

/**
 * Build ProfilePostWithReplyMeta[] from query results that include rating/opening data.
 * Extracts the duplicated pattern of building ratingMap, openingNameMap, openingFenMap,
 * calling attachPostMeta, and merging the maps.
 */
export async function attachProfilePostMeta(
  results: {
    post: PublicTopicPost;
    author: SocialAuthorProfile | null;
    rating: Pick<TopicPostRating, 'preferenceRating' | 'proficiencyRating'> | null;
    openingName: string | null;
    openingFen: string | null;
  }[],
  currentUserId?: string
): Promise<ProfilePostWithReplyMeta[]> {
  const posts: TopicPostWithAuthor[] = results.map((r) => ({
    ...r.post,
    author: r.author,
  }));

  const ratingMap = new Map(
    results
      .filter((r) => r.rating?.preferenceRating !== null || r.rating?.proficiencyRating !== null)
      .map((r) => [r.post.id, r.rating])
  );

  const openingNameMap = new Map(
    results.filter((r) => r.openingName !== null).map((r) => [r.post.id, r.openingName])
  );

  const openingFenMap = new Map(
    results.filter((r) => r.openingFen !== null).map((r) => [r.post.id, r.openingFen])
  );

  const postsWithMeta = await attachPostMeta(posts, currentUserId);

  return postsWithMeta.map((p) => ({
    ...p,
    topicKey: p.topicKey,
    rating: ratingMap.get(p.id) ?? null,
    openingName: openingNameMap.get(p.id) ?? null,
    openingFen: openingFenMap.get(p.id) ?? null,
  }));
}
