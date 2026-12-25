/**
 * What the signed-in member has published, for the app's My Page: their
 * puzzles and position-memory problems, a page at a time (the web's
 * `/mypage/problems/*`), and the count of each kind. Read for the author
 * alone, so nothing here waits for a feature or a check.
 */
import type {
  MobileOwnProblemsPage,
  MobilePublishedCounts,
} from '@blindfold-chess/features/mobile-api';
import { and, eq } from 'drizzle-orm';
import 'server-only';

import { publiclyVisible } from '@/lib/db/games-visibility';
import { countRows } from '@/lib/db/list-query';
import { getReplyMetaMap } from '@/lib/db/reply-meta-queries';
import { games } from '@/lib/db/schema';
import { POSITION_KIND_CONFIG, type PositionKind } from '@/lib/positions/kind';
import { getPositionLikeMetaMap } from '@/lib/positions/like-queries';
import { countPositions, listPositions } from '@/lib/positions/queries';

import { countOwnMobileChunks } from './chunks';

/** Problems per page of the viewer's own lists. */
export const MOBILE_OWN_PROBLEMS_PER_PAGE = 20;

export async function listOwnMobileProblems(
  viewerId: string,
  kind: PositionKind,
  page: number
): Promise<MobileOwnProblemsPage> {
  // One row past the page says whether there is a next one.
  const rows = await listPositions({
    type: kind,
    userId: viewerId,
    limit: MOBILE_OWN_PROBLEMS_PER_PAGE + 1,
    offset: (page - 1) * MOBILE_OWN_PROBLEMS_PER_PAGE,
  });
  const shown = rows.slice(0, MOBILE_OWN_PROBLEMS_PER_PAGE);
  const ids = shown.map((row) => row.id);
  const [likes, replies] = await Promise.all([
    getPositionLikeMetaMap(ids, viewerId),
    getReplyMetaMap(POSITION_KIND_CONFIG[kind].topicType, ids),
  ]);
  return {
    problems: shown.map((row) => ({
      id: row.id,
      title: row.title,
      fen: row.fen,
      createdAt: row.createdAt.toISOString(),
      likeCount: likes.get(row.id)?.likeCount ?? 0,
      commentCount: replies.get(row.id)?.replyCount ?? 0,
    })),
    page,
    hasMore: rows.length > shown.length,
  };
}

/** The games counted are those `GET /games/shared/mine` lists. */
export async function countOwnPublished(viewerId: string): Promise<MobilePublishedCounts> {
  const [puzzles, memoryPositions, gameCount, chunkCount] = await Promise.all([
    countPositions({ type: 'puzzle', userId: viewerId }),
    countPositions({ type: 'memory', userId: viewerId }),
    countRows(games, and(publiclyVisible(), eq(games.authorId, viewerId))),
    countOwnMobileChunks(viewerId),
  ]);
  return { puzzles, memoryPositions, games: gameCount, chunks: chunkCount };
}
