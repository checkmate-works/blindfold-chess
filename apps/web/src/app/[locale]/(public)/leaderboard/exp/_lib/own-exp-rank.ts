import 'server-only';

import type { LeaderboardPeriod } from '../../_lib/types';
import { getExpRanking } from './exp-ranking';
import { getExpViewerRank } from './exp-viewer-rank';

/**
 * `userId`'s rank in the Exp ranking for `period`, for the leaderboards
 * list's Exp row on both apps; `null` when they have none (no Exp in the
 * period, or hidden from the leaderboards). Read from the shared 50 when
 * they are among them, so the list agrees with the ranking's own page, and
 * otherwise counted over every member.
 */
export async function getOwnExpRank(
  userId: string,
  period: LeaderboardPeriod
): Promise<number | null> {
  const listed = (await getExpRanking(period)).find((row) => row.userId === userId);
  if (listed) return listed.rank;
  return (await getExpViewerRank(userId, period))?.rank ?? null;
}
