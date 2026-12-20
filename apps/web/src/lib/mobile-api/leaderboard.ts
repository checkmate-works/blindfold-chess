/**
 * A challenge leaderboard page as the app is sent it: the shared public
 * ranking, narrowed to what the app may show of other members and to the
 * members the viewer is not in a block relationship with.
 */
import type {
  MobileLeaderboardEntry,
  MobileLeaderboardPageResponse,
} from '@blindfold-chess/features/mobile-api';
import 'server-only';

import type { RankedLeaderboardRow } from '@/lib/db/challenge-queries';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { readLeaderboardHidden } from '@/lib/users/leaderboard-visibility';

import { getPublicLeaderboard } from '@/app/[locale]/(public)/leaderboard/_lib/get-public-leaderboard';
import { getQueriesForPeriod } from '@/app/[locale]/(public)/leaderboard/_lib/period-queries';
import type {
  LeaderboardModule,
  LeaderboardPeriod,
} from '@/app/[locale]/(public)/leaderboard/_lib/types';
import { PAGE_SIZE } from '@/app/[locale]/(public)/leaderboard/_lib/types';

export type MobileLeaderboardPageQuery = {
  module: LeaderboardModule;
  key: string;
  period: LeaderboardPeriod;
  page: number;
};

/**
 * One ranked row as the app is sent it.
 *
 * Of another member, only the username, the display name and an avatar
 * that passed the content check leave the server. Each is checked before it
 * is shown (the username rule and word filter at registration, the
 * display-name checks wherever one is saved, the image check on upload or
 * by the `check-avatars` cron). A row needs nothing more, and an unchecked or
 * flagged avatar has no passing check: the app may only show member content
 * that something filters. So the result is built field
 * by field from an allow-list: the row the query hands back carries those
 * other columns at run time (the plain `avatarUrl`, and the supporter badge
 * even though its type does not say so), and spreading it would put them on
 * the wire.
 *
 * The avatar is `row.checkedAvatarUrl`, never `row.avatarUrl`: the query
 * leaves it `null` unless the verdict `passed` was recorded for the very URL
 * the profile now points at, so a replaced image is unchecked again until
 * judged. `player.avatarUrl` is optional in the wire type only so that a
 * newer app can read an older server, which sends none.
 *
 * A member whose profile is private keeps the row, its rank and its score,
 * and is drawn anonymous, as on the web: dropping the row would skip a rank
 * and make the app's count disagree with the web's for the same board. The
 * anonymous row carries no `userId` either. There is no name on it to report
 * or block, so the app has no use for an identifier, and sending one would
 * let it link the private member's rows across boards.
 *
 * The viewer's own row is `self` with no `player`: the app labels it from
 * the account it already holds.
 */
export function toMobileLeaderboardEntry(
  row: RankedLeaderboardRow,
  viewerId: string
): MobileLeaderboardEntry {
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
  return {
    rank: row.rank,
    score: row.score,
    incorrectAnswers: row.incorrectAnswers,
    timeTaken: row.timeTaken,
    player,
    self,
  };
}

/**
 * One page of a challenge leaderboard for a signed-in viewer
 * (`GET /api/mobile/v1/leaderboard/entries`).
 *
 * Blocking hides the two members from each other: rows of anyone in
 * {@link getBlockedUserIds} (both directions, the same set that keeps their
 * posts out of the viewer's feeds) are dropped from `entries`, private rows
 * included, judged by `userId` before the row loses it. What blocking does
 * not change:
 *
 * - the rank numbers, which stay the board's own. Renumbering per viewer
 *   would make the rank here disagree with the viewer's own rank
 *   (`/leaderboard/ranks`) and with the rank quoted in feed items.
 * - `totalCount`, which still counts everyone, so a page can hold fewer than
 *   `PAGE_SIZE` rows. The page comes from the ranking shared by every viewer
 *   in the Data Cache; narrowing it there would hand one viewer's blocks to
 *   whoever reads the cache next.
 * - what a signed-out visitor, a crawler included, sees on the web's
 *   leaderboard pages. The web's `getLeaderboard` drops the same rows for a
 *   signed-in viewer in the same way. Blocking is a "stop showing me this
 *   member" control on the viewer's own signed-in screens, not a privacy
 *   boundary.
 *
 * `viewerEntry` follows the web's `getLeaderboard`: the viewer's own ranked
 * row when they are not on this page and have not hidden themselves, and
 * no lookup at all on an empty board.
 *
 * Unlike the web, a failed per-viewer read (blocks, the hidden flag, the
 * own row) is thrown, not degraded: a page that could not apply the
 * viewer's blocks would show them the members they blocked.
 */
export async function loadMobileLeaderboardPage(
  viewerId: string,
  { module, key, period, page }: MobileLeaderboardPageQuery
): Promise<MobileLeaderboardPageResponse> {
  const [{ rows, totalCount }, blockedIds, viewerHidden] = await Promise.all([
    getPublicLeaderboard(module, key, period, page),
    getBlockedUserIds(viewerId),
    readLeaderboardHidden(viewerId),
  ]);

  let viewerRow: RankedLeaderboardRow | null = null;
  const emptyBoard = rows.length === 0 && totalCount === 0;
  if (!emptyBoard && !viewerHidden && !rows.some((row) => row.userId === viewerId)) {
    viewerRow = await getQueriesForPeriod(period).getUserRankedRow(viewerId, module, key);
  }

  const blocked = new Set(blockedIds);
  const entries = rows
    .filter((row) => !blocked.has(row.userId))
    .map((row) => toMobileLeaderboardEntry(row, viewerId));

  return {
    period,
    module,
    key,
    page,
    pageSize: PAGE_SIZE,
    totalCount,
    entries,
    viewerEntry: viewerRow ? toMobileLeaderboardEntry(viewerRow, viewerId) : null,
    viewerHidden,
  };
}
