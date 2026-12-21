/**
 * The Exp ranking as the app is sent it: the web's ranking
 * (`getExpRanking`, its top 50 for the period) in pages, narrowed to what
 * the app may show of other members and to the members the viewer is not
 * in a block relationship with. The challenge boards' counterpart is
 * `./leaderboard.ts`, whose rules this follows field for field.
 */
import type {
  MobileExpLeaderboardEntry,
  MobileExpLeaderboardPageResponse,
} from '@blindfold-chess/features/mobile-api';
import 'server-only';

import { getBlockedUserIds } from '@/lib/moderation/block';
import { readLeaderboardHidden } from '@/lib/users/leaderboard-visibility';

import type { LeaderboardPeriod } from '@/app/[locale]/(public)/leaderboard/_lib/types';
import { PAGE_SIZE } from '@/app/[locale]/(public)/leaderboard/_lib/types';
import {
  type ExpLeaderboardRow,
  getExpRanking,
} from '@/app/[locale]/(public)/leaderboard/exp/_lib/exp-ranking';
import { getExpViewerRank } from '@/app/[locale]/(public)/leaderboard/exp/_lib/exp-viewer-rank';

/**
 * One ranked row as the app is sent it.
 *
 * Built field by field from an allow-list, as `toMobileLeaderboardEntry`
 * is: of another member only the id, the two names and an avatar that
 * passed the image check (`checkedAvatarUrl`, never the plain `avatarUrl`)
 * leave the server, since each of those is checked when it is written. A
 * private member keeps the row and its rank, drawn anonymous and without an
 * id, so nothing on it can be reported, blocked or linked across rankings.
 * The viewer's own row is `self` with no `player`.
 */
export function toMobileExpLeaderboardEntry(
  row: ExpLeaderboardRow,
  viewerId: string
): MobileExpLeaderboardEntry {
  const self = row.userId === viewerId;
  const player =
    self || row.username === null
      ? null
      : {
          userId: row.userId,
          username: row.username,
          displayName: row.displayName,
          avatarUrl: row.checkedAvatarUrl ?? null,
        };
  return { rank: row.rank, totalExp: row.totalExp, level: row.level, player, self };
}

/**
 * Page `page` of the Exp ranking for a signed-in viewer
 * (`GET /api/mobile/v1/leaderboard/exp`).
 *
 * The 50 rows come from the ranking every viewer shares in the Data Cache
 * and are cut into pages of `PAGE_SIZE` here. Members in a block
 * relationship with the viewer (either way) are then dropped from the page;
 * ranks and `totalCount` stay the ranking's own, as on a challenge board.
 *
 * `viewerEntry` is the viewer's row when it is not on this page: taken from
 * the 50 when they are on another page, else ranked over every member
 * (`getExpViewerRank`), and not looked up at all on an empty ranking or
 * for a viewer hidden from the leaderboards.
 *
 * Every read throws rather than degrading: a page that could not apply the
 * viewer's blocks would show them the members they blocked.
 */
export async function loadMobileExpLeaderboardPage(
  viewerId: string,
  { period, page }: { period: LeaderboardPeriod; page: number }
): Promise<MobileExpLeaderboardPageResponse> {
  const [ranking, blockedIds, viewerHidden] = await Promise.all([
    getExpRanking(period),
    getBlockedUserIds(viewerId),
    readLeaderboardHidden(viewerId),
  ]);

  const start = (page - 1) * PAGE_SIZE;
  const pageRows = ranking.slice(start, start + PAGE_SIZE);

  let viewerEntry: MobileExpLeaderboardEntry | null = null;
  if (ranking.length > 0 && !viewerHidden && !pageRows.some((row) => row.userId === viewerId)) {
    const listed = ranking.find((row) => row.userId === viewerId);
    if (listed) {
      viewerEntry = toMobileExpLeaderboardEntry(listed, viewerId);
    } else {
      const own = await getExpViewerRank(viewerId, period);
      viewerEntry = own ? { ...own, player: null, self: true } : null;
    }
  }

  const blocked = new Set(blockedIds);
  return {
    period,
    page,
    pageSize: PAGE_SIZE,
    totalCount: ranking.length,
    entries: pageRows
      .filter((row) => !blocked.has(row.userId))
      .map((row) => toMobileExpLeaderboardEntry(row, viewerId)),
    viewerEntry,
    viewerHidden,
  };
}
