import type { SQL } from 'drizzle-orm';
import { and, count, eq, inArray } from 'drizzle-orm';

import { countRows } from '@/lib/db/list-query';
import { getAnonymousViewerHash } from '@/lib/likes/visitor';

import { db, likes } from './index';

export type LikeMeta = {
  likeCount: number;
  likedByMe: boolean;
};

/**
 * Polymorphic `likes` target type for a shared game itself (vs `game_comment`).
 * Lives here (next to the generic like helpers, not in the `server-only`
 * `games` module) so non-server callers — e.g. the home-feed loader — can
 * reference it without dragging `server-only` into their module graph.
 */
export const GAME_LIKE_TARGET = 'game';

/**
 * What a list row shows for an entity nobody has liked — the `??` fallback on
 * every `likeMetaMap.get(id)`. Was four named constants and eight inline
 * literals; `EMPTY_REPLY_META` next door had already been given a name.
 */
export const EMPTY_LIKE_META: LikeMeta = { likeCount: 0, likedByMe: false };

/**
 * The condition that picks out the viewer's own like rows, for "did I like
 * this" — or `null` when the viewer has no identity a like could carry.
 *
 * A member (`currentUserId` passed) is matched on `likes.user_id`. Without
 * one, a signed-out visitor is matched on `likes.visitor_hash`, read from
 * their `bfc_visitor` cookie (`getAnonymousViewerHash`, which also answers
 * `null` when a session exists, so a member's page never shows their visitor
 * likes). With neither, the caller skips the query and answers `false`.
 *
 * @design The visitor is resolved here, at the end of the read path, so the
 * thirty-odd loaders that pass `currentUserId?` through keep their signatures;
 * threading a viewer object through all of them would be a mechanical change
 * for no gain. That rests on one premise: every page that renders a like
 * count is dynamic — `force-dynamic`, or reading the auth cookies — and no
 * like count is read inside `unstable_cache` / `use cache` (the same premise
 * the no-`revalidatePath` note on `performEntityToggleLike` records). So
 * reading `cookies()` here cannot make a static page dynamic. Never call
 * `getLikeMeta` / `getLikeMetaMap` without a `currentUserId` from inside a
 * cache: the cookie would either throw or be frozen into the cached result
 * for every viewer. A mobile API GET without a bearer user goes this way too;
 * the app sends no cookie, so it always reads "not liked".
 */
export async function resolveLikedByViewerCondition(currentUserId?: string): Promise<SQL | null> {
  if (currentUserId) return eq(likes.userId, currentUserId);
  const visitorHash = await getAnonymousViewerHash();
  return visitorHash ? eq(likes.visitorHash, visitorHash) : null;
}

/**
 * How many likes `(targetType, targetId)` has, the same for every viewer.
 * Reads no cookie (unlike {@link getLikeMeta}), so a page that is the same for
 * everyone can carry it.
 */
export async function getLikeCount(targetType: string, targetId: string): Promise<number> {
  return countRows(likes, and(eq(likes.targetType, targetType), eq(likes.targetId, targetId)));
}

/**
 * Polymorphic like-meta lookup — returns count + liked-by-me for a
 * single `(targetType, targetId)` pair.
 *
 * Generic helper shared across topics, positions, and any future
 * likeable target. "Liked by me" is the member's like when `currentUserId`
 * is given, otherwise the signed-out visitor's; see
 * {@link resolveLikedByViewerCondition}, including why this must not run
 * inside a cache without `currentUserId`.
 */
export async function getLikeMeta(
  targetType: string,
  targetId: string,
  currentUserId?: string
): Promise<LikeMeta> {
  const likeCount = await getLikeCount(targetType, targetId);

  let likedByMe = false;
  const viewerCondition = await resolveLikedByViewerCondition(currentUserId);
  if (viewerCondition) {
    const viewerLike = await db
      .select({ id: likes.id })
      .from(likes)
      .where(and(viewerCondition, eq(likes.targetType, targetType), eq(likes.targetId, targetId)))
      .limit(1);
    likedByMe = viewerLike.length > 0;
  }

  return {
    likeCount,
    likedByMe,
  };
}

/**
 * Batch variant of {@link getLikeMeta}. Uses two queries (count per id
 * + liked-by-me set) to avoid N+1.
 */
export async function getLikeMetaMap(
  targetType: string,
  targetIds: string[],
  currentUserId?: string
): Promise<Map<string, LikeMeta>> {
  const map = new Map<string, LikeMeta>();
  if (targetIds.length === 0) return map;

  const viewerCondition = await resolveLikedByViewerCondition(currentUserId);
  const [counts, viewerLikes] = await Promise.all([
    db
      .select({ targetId: likes.targetId, likeCount: count() })
      .from(likes)
      .where(and(eq(likes.targetType, targetType), inArray(likes.targetId, targetIds)))
      .groupBy(likes.targetId),
    viewerCondition
      ? db
          .select({ targetId: likes.targetId })
          .from(likes)
          .where(
            and(
              viewerCondition,
              eq(likes.targetType, targetType),
              inArray(likes.targetId, targetIds)
            )
          )
      : Promise.resolve([]),
  ]);

  const countMap = new Map(counts.map((c) => [c.targetId, c.likeCount]));
  const likedSet = new Set(viewerLikes.map((l) => l.targetId));

  for (const id of targetIds) {
    map.set(id, {
      likeCount: countMap.get(id) ?? 0,
      likedByMe: likedSet.has(id),
    });
  }

  return map;
}
