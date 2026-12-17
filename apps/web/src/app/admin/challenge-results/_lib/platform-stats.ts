/**
 * Counts behind the admin challenge platform statistics: how many challenge
 * attempts were started on each platform, and how many of them reached an
 * end.
 *
 * The unit is the attempt (`challenge_attempts`), not the result and not the
 * member. An attempt row exists from the start of a challenge and is kept
 * whether or not it was finished, so the started count includes runs the
 * player left, and the share of each platform is a share of challenges
 * started.
 */
import { ATTEMPT_MAX_AGE_MS } from '@blindfold-chess/features/challenge-attempt';
import { and, count, eq, gte, lt, sql } from 'drizzle-orm';

import {
  CHALLENGE_ATTEMPT_PLATFORMS,
  type ChallengeAttemptPlatform,
} from '@/lib/challenge/attempt-platform';
import { challengeAttempts, db } from '@/lib/db';

/** The periods on offer, as the `period` URL param spells them. */
export const PLATFORM_STATS_PERIODS = ['all', '30d', '7d'] as const;

export type PlatformStatsPeriod = (typeof PLATFORM_STATS_PERIODS)[number];

export const DEFAULT_PLATFORM_STATS_PERIOD: PlatformStatsPeriod = 'all';

const PERIOD_DAYS: Record<PlatformStatsPeriod, number | null> = { all: null, '30d': 30, '7d': 7 };

export type ChallengePlatformStatsRow = {
  platform: ChallengeAttemptPlatform;
  /** Attempts started. */
  started: number;
  /**
   * Attempts that reached an end and were consumed, whatever came of it: a
   * recorded result, a run with no answer, or a run refused for its speed.
   */
  finished: number;
  /** Attempts that recorded a result (one later removed by moderation included). */
  recorded: number;
};

/**
 * One row per platform value, zeros included and in vocabulary order, over
 * the attempts started within `period`.
 *
 * Attempts started less than {@link ATTEMPT_MAX_AGE_MS} ago are left out: the
 * server still accepts their finish, so counting them would show runs in
 * progress as never finished.
 */
export async function getChallengePlatformStats(
  period: PlatformStatsPeriod,
  now: Date = new Date()
): Promise<ChallengePlatformStatsRow[]> {
  const settledBefore = new Date(now.getTime() - ATTEMPT_MAX_AGE_MS);
  const days = PERIOD_DAYS[period];
  const startedFrom = days == null ? null : new Date(now.getTime() - days * 24 * 60 * 60 * 1000);

  const rows = await db
    .select({
      platform: challengeAttempts.platform,
      started: count(),
      finished: count(challengeAttempts.consumedAt),
      recorded:
        sql<number>`count(*) FILTER (WHERE ${eq(challengeAttempts.outcome, 'recorded')})`.mapWith(
          Number
        ),
    })
    .from(challengeAttempts)
    .where(
      and(
        lt(challengeAttempts.startedAt, settledBefore),
        startedFrom ? gte(challengeAttempts.startedAt, startedFrom) : undefined
      )
    )
    .groupBy(challengeAttempts.platform);

  const byPlatform = new Map(rows.map((row) => [row.platform, row]));
  return CHALLENGE_ATTEMPT_PLATFORMS.map(
    (platform) => byPlatform.get(platform) ?? { platform, started: 0, finished: 0, recorded: 0 }
  );
}

/** `part` out of `whole` as a percentage with one decimal, or null when `whole` is zero. */
export function percentOf(part: number, whole: number): string | null {
  return whole === 0 ? null : `${((part / whole) * 100).toFixed(1)}%`;
}
