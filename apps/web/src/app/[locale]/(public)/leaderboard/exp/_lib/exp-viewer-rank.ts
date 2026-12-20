/**
 * One member's own place in the Exp ranking, for the app's "Your rank" when
 * they are not among the 50 the ranking lists (`exp-ranking.ts`).
 *
 * Numbered as the list numbers its rows: one more than the members listed on
 * the leaderboard with strictly more Exp, so equal totals share a rank (1, 2,
 * 2, 4). Counted over every listed member rather than the cached 50, and read
 * per viewer, uncached.
 */
import { getLevel } from '@blindfold-chess/features/exp';
import { type SQL, sql } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { startOfCurrentMonth, startOfCurrentWeek } from '@/lib/db/period-range';

import type { LeaderboardPeriod } from '../../_lib/types';

export type ExpViewerRank = {
  rank: number;
  /** Exp earned in the period: all of it for `all-time`. */
  totalExp: number;
  /** The level of the member's cumulative Exp, whatever the period. */
  level: number;
};

/**
 * Who the ranking lists, against an aliased `profiles p`: the raw-SQL
 * spelling of `listedOnLeaderboard` (`@/lib/db/leaderboard-visibility`),
 * which notes the places that spell it out and keeps them in step.
 */
const LISTED_P = sql.raw('NOT p.hidden_from_leaderboard AND p.banned_at IS NULL');

/** `(user_id, total)` of every listed member with Exp in `period`. */
function totalsSql(period: LeaderboardPeriod): SQL {
  if (period === 'all-time') {
    return sql`
      SELECT ue.user_id, ue.total_exp AS total
      FROM user_exp ue
      INNER JOIN profiles p ON p.id = ue.user_id
      WHERE ${LISTED_P}`;
  }
  const start = period === 'weekly' ? startOfCurrentWeek() : startOfCurrentMonth();
  return sql`
    SELECT e.user_id, cast(coalesce(sum(e.amount), 0) as int) AS total
    FROM exp_events e
    INNER JOIN profiles p ON p.id = e.user_id
    WHERE e.created_at >= ${start.toISOString()} AND ${LISTED_P}
    GROUP BY e.user_id`;
}

type RawViewerRank = {
  total: number;
  rank: number;
  cumulative: number | null;
};

/**
 * `userId`'s rank, Exp and level in `period`, or `null` when they are not
 * on it: no Exp in the period, or not listed (hidden or suspended).
 */
export async function getExpViewerRank(
  userId: string,
  period: LeaderboardPeriod
): Promise<ExpViewerRank | null> {
  const [row] = await db.execute<RawViewerRank>(sql`
    WITH totals AS (${totalsSql(period)})
    SELECT mine.total::int AS total,
           (1 + (SELECT count(*) FROM totals other WHERE other.total > mine.total))::int AS rank,
           (SELECT ue.total_exp FROM user_exp ue WHERE ue.user_id = mine.user_id)::int AS cumulative
    FROM totals mine
    WHERE mine.user_id = ${userId}
  `);
  if (!row) return null;
  return {
    rank: Number(row.rank),
    totalExp: Number(row.total),
    level: getLevel(Number(row.cumulative ?? 0)),
  };
}
