/**
 * Problem Catalog for the App (アプリ向け問題一覧) — every puzzle, or every
 * position-memory problem, the app may show a member, a page at a time, in
 * the orders the web's lists offer (`GET /api/mobile/v1/puzzles/browse` and
 * `.../position-memory/browse`).
 *
 * @description
 * The web lists every live problem. The app lists those `offeredProblemsSql`
 * lets the member see: another member's once its text passed the check, a
 * featured one, and the member's own at once (marked `checked: false` until
 * others are shown it). The featured sets (`GET /puzzles`, with the Daily
 * Puzzle, and `GET /position-memory`) stay as they are: they are what a
 * signed-out player gets, and what app versions without this list read.
 *
 * @design Two rules a featured problem is not otherwise under
 * A featured problem stays open to everyone, whoever wrote it, because the
 * operator picked it. In this list it is one member's submission among
 * others, so here it also leaves for a viewer who blocked its author (as on
 * the web's list) or has an open report on it.
 *
 * @design Built field by field
 * The author goes through `toMobileProblemAuthor` and the rest is picked one
 * by one, so neither the text check's columns nor an unchecked avatar can
 * reach the wire by being spread.
 */
import type {
  MobileProblemCatalogItem,
  MobileProblemCatalogPage,
  MobileProblemSort,
} from '@blindfold-chess/features/mobile-api';
import { and, desc, not } from 'drizzle-orm';
import 'server-only';

import { truncateContent } from '@/lib/content/truncate-content';
import { db } from '@/lib/db';
import { getLikeMetaMap } from '@/lib/db/like-queries';
import { presentableProfileJoinOn } from '@/lib/db/profile-select';
import { positions, problemTextPassedSql, profiles } from '@/lib/db/schema';
import { excludeBlockedAuthors, getBlockedUserIds } from '@/lib/moderation/block';
import { POSITION_KIND_CONFIG, type PositionKind } from '@/lib/positions/kind';
import { POSITION_LIKE_TARGET } from '@/lib/positions/like-actions';
import { buildPositionOrderBy } from '@/lib/positions/queries';

import { featuredProblemSql, offeredProblemsSql } from './offered-problem';
import { mobilePlayerColumns } from './player';
import { toMobileProblemAuthor } from './problem-author';
import { countMobileTopicComments } from './topic-comments';
import { viewerOpenReportSql } from './viewer-open-report';

/** Problems per page. */
export const MOBILE_PROBLEMS_PER_PAGE = 20;

/**
 * Characters of a description a row carries. A row draws two lines of it and
 * the page has the whole, which can be 5,000 characters.
 */
const EXCERPT_LENGTH = 160;

/** One page of the problems of `kind` that `viewerId` may be shown, in the order `sort`. */
export async function listMobileProblemCatalog(
  viewerId: string,
  kind: PositionKind,
  { sort, page }: { sort: MobileProblemSort; page: number }
): Promise<MobileProblemCatalogPage> {
  const { topicType } = POSITION_KIND_CONFIG[kind];
  const [blockedIds, notBlocked] = await Promise.all([
    getBlockedUserIds(viewerId),
    excludeBlockedAuthors(positions.userId, viewerId),
  ]);
  // One row past the page says whether there is a next one.
  const rows = await db
    .select({
      id: positions.id,
      title: positions.title,
      fen: positions.fen,
      description: positions.description,
      createdAt: positions.createdAt,
      userId: positions.userId,
      ...mobilePlayerColumns(),
      textPassed: problemTextPassedSql(),
      featured: featuredProblemSql(kind).mapWith(Boolean),
    })
    .from(positions)
    .leftJoin(profiles, presentableProfileJoinOn(positions.userId))
    .where(
      and(
        offeredProblemsSql(kind, viewerId),
        notBlocked,
        not(viewerOpenReportSql(viewerId, 'position', positions.id))
      )
    )
    // The id last: two problems of the same instant must not trade places
    // between one page and the next.
    .orderBy(...buildPositionOrderBy(sort, topicType), desc(positions.id))
    .limit(MOBILE_PROBLEMS_PER_PAGE + 1)
    .offset((page - 1) * MOBILE_PROBLEMS_PER_PAGE);

  const shown = rows.slice(0, MOBILE_PROBLEMS_PER_PAGE);
  const ids = shown.map((row) => row.id);
  const [likes, comments] = await Promise.all([
    getLikeMetaMap(POSITION_LIKE_TARGET, ids, viewerId),
    countMobileTopicComments(topicType, ids),
  ]);

  return {
    problems: shown.map((row): MobileProblemCatalogItem => {
      const like = likes.get(row.id);
      return {
        id: row.id,
        title: row.title,
        fen: row.fen,
        description: row.description ? truncateContent(row.description, EXCERPT_LENGTH) : null,
        createdAt: row.createdAt.toISOString(),
        ...toMobileProblemAuthor(
          {
            userId: row.userId,
            username: row.username,
            displayName: row.displayName,
            checkedAvatarUrl: row.checkedAvatarUrl,
            banned: row.bannedAt !== null,
          },
          viewerId,
          blockedIds
        ),
        // SQL NULL (no verdict yet) is not a pass.
        checked: row.textPassed === true || row.featured,
        likeCount: like?.likeCount ?? 0,
        liked: like?.likedByMe ?? false,
        commentCount: comments.get(row.id) ?? 0,
      };
    }),
    page,
    hasMore: rows.length > MOBILE_PROBLEMS_PER_PAGE,
  };
}
