/**
 * What the signed-in member has liked, for the app's list of it: puzzles and
 * position-memory problems here, published games in `shared-games.ts`
 * (`listLikedMobileSharedGames`), posts under the square and opening topics
 * in `topic-posts.ts` (`listLikedMobileTopicPosts`), chunks in `chunks.ts`
 * (`listLikedMobileChunks`), each the latest like first.
 *
 * A like can be made on the web, on content the app may not show: a
 * puzzle or a game whose text has not passed the check, another member's
 * position-memory problem that is not featured. Every read applies the rules of the content's own page, so a row
 * always opens and a liked thing the app may not show is left out. That is
 * also why no total is sent: it would not match what the web counts.
 *
 * The web's `/mypage/likes` lists only the posts; the problems and the games
 * have a list in the app alone.
 */
import type {
  MobileLatestLike,
  MobileLikedKind,
  MobileLikedProblemsPage,
} from '@blindfold-chess/features/mobile-api';
import { and, desc, eq } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { likes, positions } from '@/lib/db/schema';
import type { PositionKind } from '@/lib/positions/kind';
import { POSITION_LIKE_TARGET } from '@/lib/positions/like-actions';

import { latestLikedChunkAt } from './chunks';
import { offeredProblemsSql } from './offered-problem';
import { latestLikedSharedGameAt } from './shared-games';
import { latestLikedTopicPostAt } from './topic-posts';

/** Problems per page of the viewer's liked lists. */
export const MOBILE_LIKED_PROBLEMS_PER_PAGE = 20;

function readLikedProblems(
  viewerId: string,
  kind: PositionKind,
  { limit, offset }: { limit: number; offset: number }
) {
  return db
    .select({
      id: positions.id,
      title: positions.title,
      fen: positions.fen,
      likedAt: likes.createdAt,
    })
    .from(likes)
    .innerJoin(positions, eq(positions.id, likes.targetId))
    .where(
      and(
        eq(likes.userId, viewerId),
        eq(likes.targetType, POSITION_LIKE_TARGET),
        offeredProblemsSql(kind, viewerId)
      )
    )
    .orderBy(desc(likes.createdAt), desc(likes.id))
    .limit(limit)
    .offset(offset);
}

export async function listLikedMobileProblems(
  viewerId: string,
  kind: PositionKind,
  page: number
): Promise<MobileLikedProblemsPage> {
  // One row past the page says whether there is a next one.
  const rows = await readLikedProblems(viewerId, kind, {
    limit: MOBILE_LIKED_PROBLEMS_PER_PAGE + 1,
    offset: (page - 1) * MOBILE_LIKED_PROBLEMS_PER_PAGE,
  });
  return {
    problems: rows
      .slice(0, MOBILE_LIKED_PROBLEMS_PER_PAGE)
      .map(({ id, title, fen }) => ({ id, title, fen })),
    page,
    hasMore: rows.length > MOBILE_LIKED_PROBLEMS_PER_PAGE,
  };
}

/**
 * The kind of the viewer's latest like among those the lists show, which is
 * the list the app opens first: a member who only likes games would otherwise
 * be met by an empty list of puzzles.
 */
export async function latestMobileLike(viewerId: string): Promise<MobileLatestLike> {
  const newest = { limit: 1, offset: 0 };
  const [[puzzle], [memory], sharedGameAt, topicPostAt, chunkAt] = await Promise.all([
    readLikedProblems(viewerId, 'puzzle', newest),
    readLikedProblems(viewerId, 'memory', newest),
    latestLikedSharedGameAt(viewerId),
    latestLikedTopicPostAt(viewerId),
    latestLikedChunkAt(viewerId),
  ]);
  const candidates: { kind: MobileLikedKind; at: Date | undefined }[] = [
    { kind: 'puzzle', at: puzzle?.likedAt },
    { kind: 'memoryPosition', at: memory?.likedAt },
    { kind: 'sharedGame', at: sharedGameAt },
    { kind: 'topicPost', at: topicPostAt },
    { kind: 'chunk', at: chunkAt },
  ];
  const latest = candidates
    .flatMap(({ kind, at }) => (at ? [{ kind, at }] : []))
    .toSorted((a, b) => b.at.getTime() - a.at.getTime())[0];
  return { kind: latest?.kind ?? null };
}
