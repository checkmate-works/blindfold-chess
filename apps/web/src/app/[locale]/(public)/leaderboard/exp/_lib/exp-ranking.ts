/**
 * The Exp ranking (Exp ランキング): the top {@link EXP_LEADERBOARD_LIMIT}
 * members by Exp in a period, shared by the web's page (`getExpLeaderboard`)
 * and the app's (`GET /api/mobile/v1/leaderboard/exp`), so both list the same
 * members in the same order with the same ranks.
 *
 * Not a `'use server'` module: every export of one becomes a Server Action a
 * browser can call, and these reads are for the server alone. They throw on
 * failure; the web's action degrades to an empty list, the app's endpoint
 * answers with an error.
 */
import { unstable_cache } from 'next/cache';

import { getLevel } from '@blindfold-chess/features/exp';
import { and, asc, desc, eq, gte, sql, sum } from 'drizzle-orm';
import 'server-only';

import { EXP_LEADERBOARD_CACHE_TAG } from '@/lib/cache-tags';
import {
  checkedAvatarUrlOrNull,
  db,
  expEvents,
  maskedSocialAuthorColumns,
  profiles,
  userExp,
} from '@/lib/db';
import { listedOnLeaderboard } from '@/lib/db/leaderboard-visibility';
import { startOfCurrentMonth, startOfCurrentWeek } from '@/lib/db/period-range';

import type { LeaderboardPeriod } from '../../_lib/types';

export type ExpLeaderboardRow = {
  userId: string;
  /** `null` with the other identity fields when the player is private. */
  username: string | null;
  displayName: string | null;
  avatarUrl: string | null;
  /**
   * The avatar only when the image check passed this very URL, for the app,
   * which shows no unchecked image (`checkedAvatarUrlOrNull`). Optional
   * because a ranking cached before the field existed lacks it.
   */
  checkedAvatarUrl?: string | null;
  totalExp: number;
  level: number;
  rank: number;
};

/** How many members the ranking lists, on the web and in the app. */
export const EXP_LEADERBOARD_LIMIT = 50;

const REVALIDATE_SECONDS = 60;

// ---------------------------------------------------------------------------
// Ranking
// ---------------------------------------------------------------------------

type RankableRow = { totalExp: number };

/**
 * Number rows that are already sorted by descending EXP, giving equal totals
 * an equal rank and resuming at the row position after them: 1, 2, 2, 4.
 *
 * EXP is a single number with no tie-break behind it, so ties here are the
 * normal case rather than a rare coincidence — numbering rows by position
 * would show two players holding exactly the same EXP as 4th and 5th, and
 * which of them got 4th would be whatever order the database happened to
 * return. The score boards rank the same way, in SQL (`RANK()` in
 * `@/lib/db/challenge-queries`); this list is capped at
 * {@link EXP_LEADERBOARD_LIMIT} rows and already fully materialised, so it
 * numbers them here instead.
 */
function withCompetitionRank<T extends RankableRow>(rows: T[]): Array<T & { rank: number }> {
  let rank = 0;
  let previousExp: number | null = null;

  return rows.map((row, index) => {
    if (row.totalExp !== previousExp) {
      rank = index + 1;
      previousExp = row.totalExp;
    }
    return { ...row, rank };
  });
}

// ---------------------------------------------------------------------------
// All-time ranking (from user_exp)
// ---------------------------------------------------------------------------

const getCachedAllTimeRanking = unstable_cache(
  async (): Promise<ExpLeaderboardRow[]> => {
    const results = await db
      .select({
        userId: userExp.userId,
        totalExp: userExp.totalExp,
        username: maskedSocialAuthorColumns().username,
        displayName: maskedSocialAuthorColumns().displayName,
        avatarUrl: maskedSocialAuthorColumns().avatarUrl,
        checkedAvatarUrl: checkedAvatarUrlOrNull(),
      })
      .from(userExp)
      .innerJoin(profiles, eq(profiles.id, userExp.userId))
      .where(listedOnLeaderboard())
      // `username` breaks the ties that `total_exp` alone leaves open, so the
      // order of equally-ranked players is stable between reads instead of
      // being whatever the database returned this time.
      .orderBy(desc(userExp.totalExp), asc(profiles.username))
      .limit(EXP_LEADERBOARD_LIMIT);

    return withCompetitionRank(
      results.map((r) => ({
        userId: r.userId,
        username: r.username,
        displayName: r.displayName,
        avatarUrl: r.avatarUrl,
        checkedAvatarUrl: r.checkedAvatarUrl,
        totalExp: r.totalExp,
        level: getLevel(r.totalExp),
      }))
    );
  },
  ['exp-leaderboard-ranking', 'all-time'],
  { revalidate: REVALIDATE_SECONDS, tags: [EXP_LEADERBOARD_CACHE_TAG] }
);

// ---------------------------------------------------------------------------
// Period ranking (from exp_events)
// ---------------------------------------------------------------------------

function getCachedPeriodRanking(period: Exclude<LeaderboardPeriod, 'all-time'>) {
  return unstable_cache(
    async (): Promise<ExpLeaderboardRow[]> => {
      const startDate = period === 'weekly' ? startOfCurrentWeek() : startOfCurrentMonth();

      const totalExpAlias = sql<number>`cast(coalesce(${sum(expEvents.amount)}, 0) as int)`;

      const results = await db
        .select({
          userId: expEvents.userId,
          totalExp: totalExpAlias,
          cumulativeTotalExp: userExp.totalExp,
          username: maskedSocialAuthorColumns().username,
          displayName: maskedSocialAuthorColumns().displayName,
          avatarUrl: maskedSocialAuthorColumns().avatarUrl,
          checkedAvatarUrl: checkedAvatarUrlOrNull(),
        })
        .from(expEvents)
        .innerJoin(profiles, eq(profiles.id, expEvents.userId))
        .leftJoin(userExp, eq(userExp.userId, expEvents.userId))
        .where(and(gte(expEvents.createdAt, startDate), listedOnLeaderboard()))
        // `profiles.id` makes every `profiles` column functionally dependent,
        // which the masked identity columns need: they read `deleted_at` and
        // `profile_visibility` too.
        .groupBy(expEvents.userId, userExp.totalExp, profiles.id)
        .orderBy(desc(totalExpAlias), asc(profiles.username))
        .limit(EXP_LEADERBOARD_LIMIT);

      return withCompetitionRank(
        results.map((r) => ({
          userId: r.userId,
          username: r.username,
          displayName: r.displayName,
          avatarUrl: r.avatarUrl,
          checkedAvatarUrl: r.checkedAvatarUrl,
          totalExp: r.totalExp,
          level: getLevel(r.cumulativeTotalExp ?? 0),
        }))
      );
    },
    ['exp-leaderboard-ranking', period],
    { revalidate: REVALIDATE_SECONDS, tags: [EXP_LEADERBOARD_CACHE_TAG] }
  )();
}

/** The ranking for `period`, from the Data Cache shared by every viewer. */
export async function getExpRanking(period: LeaderboardPeriod): Promise<ExpLeaderboardRow[]> {
  return period === 'all-time' ? getCachedAllTimeRanking() : getCachedPeriodRanking(period);
}
