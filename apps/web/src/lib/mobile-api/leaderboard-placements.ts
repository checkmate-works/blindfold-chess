import type { LeaderboardPeriod } from '@blindfold-chess/features/challenge-records';
import 'server-only';

import {
  getUserAllTimeRank,
  getUserMonthlyRank,
  getUserWeeklyRank,
} from '@/lib/db/challenge-queries';
import type { ChallengeMenuType } from '@/lib/db/practice-menu-types';
import { LEADERBOARD_KEYS } from '@/lib/games/leaderboard-keys';
import { captureError } from '@/lib/sentry/capture-error';

/** The leaderboard periods, in the order the app lists them. */
const PERIODS = [
  { period: 'all-time', getRank: getUserAllTimeRank },
  { period: 'monthly', getRank: getUserMonthlyRank },
  { period: 'weekly', getRank: getUserWeeklyRank },
] as const satisfies readonly { period: LeaderboardPeriod; getRank: unknown }[];

export type LeaderboardPlacement = {
  period: LeaderboardPeriod;
  /** 1-based, numbered as the web's leaderboard numbers it (`RANK()`). */
  rank: number;
};

/**
 * Where `userId` now stands on the leaderboard of `menuType` / `leaderboardKey`
 * in each period, read straight from the scores rather than through the
 * leaderboard pages' five-minute cache, so a run that just landed counts.
 *
 * A period the player has no place in — no run in it, or hidden from the
 * leaderboard by their privacy setting — is left out, and so is one whose
 * query failed: the placements are an extra on a result that is already
 * recorded, so one failed read must not take the others with it.
 *
 * A failed read is still reported to Sentry. It is not an expected outcome —
 * "no place" resolves to null and never rejects — but a rejected query in the
 * database, so tolerating it in the answer must not hide it. The `period` tag
 * tells a single broken ranking query apart from the database being down.
 */
export async function getLeaderboardPlacements(
  userId: string,
  menuType: ChallengeMenuType,
  leaderboardKey: string
): Promise<LeaderboardPlacement[]> {
  const keys: readonly string[] = LEADERBOARD_KEYS[menuType];
  if (!keys.includes(leaderboardKey)) return [];

  const placements = await Promise.all(
    PERIODS.map(async ({ period, getRank }): Promise<LeaderboardPlacement | null> => {
      try {
        const result = await getRank(userId, menuType, leaderboardKey);
        return result ? { period, rank: result.rank } : null;
      } catch (error) {
        captureError(error, '[mobile finish] leaderboard placement read failed', {
          tags: { feature: 'mobile-api', route: 'challenges/finish', period },
        });
        return null;
      }
    })
  );
  return placements.filter((p): p is LeaderboardPlacement => p !== null);
}
