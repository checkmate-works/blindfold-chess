import { getReviewedGameIdSet } from '@/lib/ai-review/queries';
import {
  EMPTY_LIKE_META,
  GAME_LIKE_TARGET,
  type LikeMeta,
  getLikeMetaMap,
} from '@/lib/db/like-queries';
import {
  EMPTY_REPLY_META,
  type ReplyMeta,
  getGameCommentMetaMap,
} from '@/lib/db/reply-meta-queries';

/** What a published game's card shows besides the game itself. */
export type SharedGameCardMeta = {
  likeMeta: LikeMeta;
  /** The comments on the game (`game_comments`). */
  replyMeta: ReplyMeta;
  /** The game has an AI review, in any language. */
  reviewed: boolean;
};

/**
 * Load the likes, the comments and the AI-review badge for a page of
 * published games, and return a lookup over them: one query of each kind per
 * page, never one per card. A game without a row in one of them gets its
 * zeroed value here rather than at each card, and no games cost no query.
 */
export async function getSharedGameCardMeta(
  gameIds: string[],
  viewerId?: string
): Promise<(gameId: string) => SharedGameCardMeta> {
  const [likeMetaMap, commentMetaMap, reviewedIds] = await Promise.all([
    getLikeMetaMap(GAME_LIKE_TARGET, gameIds, viewerId),
    getGameCommentMetaMap(gameIds),
    getReviewedGameIdSet(gameIds),
  ]);

  return (gameId) => ({
    likeMeta: likeMetaMap.get(gameId) ?? EMPTY_LIKE_META,
    replyMeta: commentMetaMap.get(gameId) ?? EMPTY_REPLY_META,
    reviewed: reviewedIds.has(gameId),
  });
}
