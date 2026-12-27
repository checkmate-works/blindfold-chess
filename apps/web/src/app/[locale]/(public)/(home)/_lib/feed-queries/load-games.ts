import { and, inArray } from 'drizzle-orm';

import { SOCIAL_AUTHOR_COLUMNS, db, games, presentableProfileJoinOn, profiles } from '@/lib/db';
import { publiclyVisible } from '@/lib/db/games-visibility';
import { finalFenOf } from '@/lib/games/final-fen';
import { playSettingsToThumbnailDisplay } from '@/lib/games/play-settings-thumbnail';
import { getSharedGameCardMeta } from '@/lib/games/shared-game-card-meta';
import { toSocialAuthorProfile } from '@/lib/users/author-profile';

import type { GameFeedData } from '../types';

/**
 * Bulk-load the `game` entities referenced by a slice of feed rows, plus their
 * per-viewer like meta (`target_type = 'game'`) and comment meta (`game_comments`
 * keyed by `game_id`). `moves` is read only to replay the game to its final
 * position and is not returned; the start-of-game blindfold settings are folded
 * into `thumbnailDisplay`, so the card shows that position as it was played
 * (ghosts / stones / single colour). Only `public`, non-deleted games are returned — a game
 * the author later set private (planned) or soft-deleted silently drops out of
 * the feed, matching the deleted-entity handling the other loaders use.
 */
export async function loadGamesForFeed(
  gameIds: string[],
  currentUserId: string | undefined
): Promise<Map<string, GameFeedData>> {
  const map = new Map<string, GameFeedData>();
  if (gameIds.length === 0) return map;

  const rows = await db
    .select({
      id: games.id,
      title: games.title,
      startingFen: games.startingFen,
      moves: games.moves,
      playSettings: games.playSettings,
      playerColor: games.playerColor,
      result: games.result,
      createdAt: games.createdAt,
      author: SOCIAL_AUTHOR_COLUMNS,
    })
    .from(games)
    .leftJoin(profiles, presentableProfileJoinOn(games.authorId))
    .where(and(inArray(games.id, gameIds), publiclyVisible()));

  const cardMetaOf = await getSharedGameCardMeta(
    rows.map((r) => r.id),
    currentUserId
  );

  for (const row of rows) {
    const { likeMeta, replyMeta, reviewed } = cardMetaOf(row.id);
    map.set(row.id, {
      id: row.id,
      title: row.title,
      finalFen: finalFenOf(row) ?? null,
      thumbnailDisplay: playSettingsToThumbnailDisplay(row.playSettings, row.playerColor),
      playerColor: row.playerColor,
      result: row.result,
      createdAt: row.createdAt.toISOString(),
      author: toSocialAuthorProfile(row.author),
      likeMeta,
      replyMeta,
      aiReviewed: reviewed,
    });
  }

  return map;
}
