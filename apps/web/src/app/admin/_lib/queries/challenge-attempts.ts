/**
 * Counts behind the dashboard's challenges: how many challenge attempts were
 * started on each platform, and how many of them reached an end.
 *
 * The unit is the attempt (`challenge_attempts`), not the result and not the
 * member. An attempt row exists from the start of a challenge and is kept
 * whether or not it was finished, so the started count includes runs the
 * player left, and the share of each platform is a share of challenges
 * started.
 *
 * Attempts started less than {@link ATTEMPT_MAX_AGE_MS} ago are left out: the
 * server still accepts their finish, so counting them would show runs in
 * progress as never finished.
 */
import { ATTEMPT_MAX_AGE_MS } from '@blindfold-chess/features/challenge-attempt';
import { and, count, eq, gte, lt, lte, sql } from 'drizzle-orm';

import {
  CHALLENGE_ATTEMPT_PLATFORMS,
  type ChallengeAttemptPlatform,
} from '@/lib/challenge/attempt-platform';
import { challengeAttempts, db } from '@/lib/db';
import { utcDateSql } from '@/lib/db/utc-date-sql';

export type ChallengeAttemptCounts = {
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

export type ChallengePlatformCounts = ChallengeAttemptCounts & {
  platform: ChallengeAttemptPlatform;
};

/** One platform's attempts started on one UTC day (`YYYY-MM-DD`). */
export type ChallengeAttemptDay = ChallengePlatformCounts & { date: string };

const attemptCounts = () => ({
  started: count(),
  finished: count(challengeAttempts.consumedAt),
  recorded:
    sql<number>`count(*) FILTER (WHERE ${eq(challengeAttempts.outcome, 'recorded')})`.mapWith(
      Number
    ),
});

function isSettled(now: Date) {
  return lt(challengeAttempts.startedAt, new Date(now.getTime() - ATTEMPT_MAX_AGE_MS));
}

/** Attempts started from `start` to `end`, both inclusive, per UTC day and platform. */
export async function getChallengeAttemptDays(
  start: Date,
  end: Date,
  now: Date = new Date()
): Promise<ChallengeAttemptDay[]> {
  const dateExpr = utcDateSql(challengeAttempts.startedAt);
  return db
    .select({
      platform: challengeAttempts.platform,
      date: dateExpr.as('date'),
      ...attemptCounts(),
    })
    .from(challengeAttempts)
    .where(
      and(
        isSettled(now),
        gte(challengeAttempts.startedAt, start),
        lte(challengeAttempts.startedAt, end)
      )
    )
    .groupBy(challengeAttempts.platform, dateExpr);
}

/** Every attempt ever started, per platform. */
export async function getChallengePlatformTotals(
  now: Date = new Date()
): Promise<ChallengePlatformCounts[]> {
  const rows = await db
    .select({ platform: challengeAttempts.platform, ...attemptCounts() })
    .from(challengeAttempts)
    .where(isSettled(now))
    .groupBy(challengeAttempts.platform);
  return sumByPlatform(rows);
}

export function sumAttempts(rows: readonly ChallengeAttemptCounts[]): ChallengeAttemptCounts {
  return rows.reduce<ChallengeAttemptCounts>(
    (sum, row) => ({
      started: sum.started + row.started,
      finished: sum.finished + row.finished,
      recorded: sum.recorded + row.recorded,
    }),
    { started: 0, finished: 0, recorded: 0 }
  );
}

/** One row per platform value, zeros included and in vocabulary order. */
export function sumByPlatform(rows: readonly ChallengePlatformCounts[]): ChallengePlatformCounts[] {
  return CHALLENGE_ATTEMPT_PLATFORMS.map((platform) => ({
    platform,
    ...sumAttempts(rows.filter((row) => row.platform === platform)),
  }));
}
