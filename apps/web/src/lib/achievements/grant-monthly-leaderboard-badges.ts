import type { PeriodRange } from '@blindfold-chess/features/utils';
import { and, eq, sql } from 'drizzle-orm';

import { bestScoreOrderSql } from '@/lib/db/best-score-order';
import { db } from '@/lib/db/index';
import { listedOnLeaderboardPSql } from '@/lib/db/leaderboard-visibility';
import { achievements, notifications, userAchievements } from '@/lib/db/schema';
import type { DbTx } from '@/lib/db/types';

import {
  type GrantedBadgeInfo,
  getMonthRange,
  getPreviousMonth,
  groupGrantedBadgesByUser,
  monthlyGrantNotificationGroupKey,
} from './monthly-leaderboard-grants';
import { isMonthlyLeaderboardCriteria } from './type-guards';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type RankedRow = {
  user_id: string;
  score: number;
  incorrect_answers: number;
  time_taken: number;
  rank: number;
};

type GrantSummary = {
  slug: string;
  menuType: string;
  leaderboardKey: string;
  placement: number;
  granted: number;
  skipped: number;
};

export type GrantMonthlyLeaderboardBadgesResult = {
  year: number;
  month: number;
  totalGranted: number;
  totalSkipped: number;
  notificationsSent: number;
  results: GrantSummary[];
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Serialise the check-then-insert for one grant key across concurrent runs of
 * this batch. `user_achievements` deliberately has no unique constraint
 * (repeatable badges legitimately have several rows per user/achievement), and
 * notifications have none on `group_key`, so the existence check alone is
 * racy: two overlapping runs — a repeated cron delivery, or a manual re-run
 * while the scheduled one is in flight — can both see "not granted yet" and
 * both insert. A transaction-scoped advisory lock makes the second run wait
 * for the first to commit, after which its check sees the row. It is released
 * at commit, so it is safe behind a transaction-mode connection pooler.
 */
async function lockGrantKey(tx: DbTx, key: string): Promise<void> {
  await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${key}))`);
}

// ---------------------------------------------------------------------------
// Per-definition processing
// ---------------------------------------------------------------------------

type AchievementDef = typeof achievements.$inferSelect;

type ProcessedAchievement = {
  summary: GrantSummary;
  /** Badges granted by this definition, one entry per receiving user. */
  granted: Array<{ userId: string; info: GrantedBadgeInfo }>;
};

/**
 * Grant a single monthly-leaderboard achievement definition: rank the previous
 * month's results, then idempotently award the badge to the placement winner.
 * Returns `null` when `def` is not a monthly-leaderboard criteria.
 */
async function processAchievementDef(
  def: AchievementDef,
  range: PeriodRange,
  year: number,
  month: number
): Promise<ProcessedAchievement | null> {
  const criteria = def.criteria;
  if (!isMonthlyLeaderboardCriteria(criteria)) {
    return null;
  }

  const { menuType, leaderboardKey, placement } = criteria;

  // Query the users at this placement for this menu_type + leaderboard_key in
  // the previous month. Uses DISTINCT ON to get each user's best score, then
  // ranks them. Ranking: Score DESC -> Incorrect ASC -> Time ASC
  //
  // `RANK()`, matching how the leaderboard itself ranks (see
  // `@/lib/db/challenge-queries`): players who match on all three columns are
  // shown as sharing a placement, so they must share the badge for it too.
  // Under `ROW_NUMBER()` the two were ordered arbitrarily, which handed one of
  // two players shown as joint 1st the gold badge and the other the silver
  // one — and gave the player shown 3rd the badge for 2nd. A shared placement
  // grants the badge to everyone holding it and leaves the placements it
  // swallowed ungranted, exactly as the board reads.
  //
  // Users with `profiles.hidden_from_leaderboard`, and suspended accounts
  // (`profiles.banned_at`), both checked at batch execution time — the
  // current value is the policy — are excluded BEFORE
  // ranking, not by skipping the grant afterwards: skipping after ranking
  // would let a hidden user absorb a placement, so the user shown at that
  // placement on the public leaderboard would get no badge.
  //
  // Results removed by moderation (`deleted_at` set) are excluded inside the
  // DISTINCT ON, before ranking, for the same reason: dropping them after
  // ranking would let a removed score absorb a placement, and picking each
  // user's best before dropping them would hide that user's best live result
  // behind the removed one. The condition is spelled out because this is raw
  // SQL, which cannot compose the drizzle `liveChallengeResult()` predicate.
  //
  // A removal only affects rankings computed after it. Badges already granted
  // are not revoked, by the same rule that keeps a promoted belt rank: taking
  // back something awarded is a separate moderation decision, and a player
  // who cheats has the account ban for that.
  const rankedRows = await db.execute<RankedRow>(sql`
    SELECT user_id, score, incorrect_answers, time_taken, rank::int
    FROM (
      SELECT
        best.user_id, best.score, best.incorrect_answers, best.time_taken,
        RANK() OVER (ORDER BY ${bestScoreOrderSql()}) AS rank
      FROM (
        SELECT DISTINCT ON (user_id)
          user_id, score, incorrect_answers, time_taken
        FROM challenge_results
        WHERE menu_type = ${menuType}
          AND leaderboard_key = ${leaderboardKey}
          AND created_at >= ${range.start.toISOString()}
          AND created_at < ${range.end.toISOString()}
          AND deleted_at IS NULL
        ORDER BY user_id, ${bestScoreOrderSql()}
      ) best
      JOIN profiles p ON p.id = best.user_id AND ${listedOnLeaderboardPSql()}
    ) ranked
    WHERE rank = ${placement}
  `);

  let granted = 0;
  let skipped = 0;
  const grantedBadges: ProcessedAchievement['granted'] = [];

  // NOTE: The WHERE clause `rank = ${placement}` keeps this to the handful of
  // users actually holding that placement — one, except in the rare month when
  // players tie on score, incorrect answers AND time — so the per-row
  // idempotency check + INSERT below does not cause an N+1 problem. If the
  // placement filter is ever relaxed to return whole pages, consider switching
  // to a bulk INSERT with ON CONFLICT.
  for (const row of rankedRows) {
    const inserted = await db.transaction(async (tx) => {
      await lockGrantKey(tx, `monthly-badge:${row.user_id}:${def.id}:${year}-${month}`);

      // Idempotency check: skip if badge already granted for this year/month.
      const existing = await tx
        .select({ id: userAchievements.id })
        .from(userAchievements)
        .where(
          and(
            eq(userAchievements.userId, row.user_id),
            eq(userAchievements.achievementId, def.id),
            sql`${userAchievements.metadata}->>'year' = ${String(year)}`,
            sql`${userAchievements.metadata}->>'month' = ${String(month)}`
          )
        )
        .limit(1);

      if (existing.length > 0) return false;

      await tx.insert(userAchievements).values({
        userId: row.user_id,
        achievementId: def.id,
        metadata: {
          year,
          month,
          menuType,
          leaderboardKey,
          placement,
          score: row.score,
          incorrectAnswers: row.incorrect_answers,
          timeTaken: row.time_taken,
        },
      });
      return true;
    });

    if (!inserted) {
      skipped += 1;
      continue;
    }

    granted += 1;
    grantedBadges.push({
      userId: row.user_id,
      info: { slug: def.slug, menuType, leaderboardKey, placement },
    });
  }

  return {
    summary: { slug: def.slug, menuType, leaderboardKey, placement, granted, skipped },
    granted: grantedBadges,
  };
}

/**
 * Send one `achievement_granted` notification per user covering all of that
 * user's newly granted badges. Idempotent via a per-user/month group key.
 * Returns the number of notifications actually inserted.
 */
async function sendGrantNotifications(
  grantedByUser: Map<string, GrantedBadgeInfo[]>,
  year: number,
  month: number
): Promise<number> {
  let notificationsSent = 0;
  for (const [userId, badges] of grantedByUser) {
    const groupKey = monthlyGrantNotificationGroupKey(userId, year, month);

    const inserted = await db.transaction(async (tx) => {
      await lockGrantKey(tx, groupKey);

      const existingNotification = await tx
        .select({ id: notifications.id })
        .from(notifications)
        .where(and(eq(notifications.userId, userId), eq(notifications.groupKey, groupKey)))
        .limit(1);

      if (existingNotification.length > 0) return false;

      await tx.insert(notifications).values({
        userId,
        actorId: null,
        type: 'achievement_granted',
        targetType: 'achievement',
        targetId: null,
        groupKey,
        metadata: { badges, year, month },
      });
      return true;
    });

    if (!inserted) continue;

    notificationsSent += 1;
  }
  return notificationsSent;
}

// ---------------------------------------------------------------------------
// Main logic
// ---------------------------------------------------------------------------

/**
 * Award every `monthly_leaderboard` achievement for the UTC calendar month
 * before `now`, then send each newly badged user one notification.
 *
 * Safe to re-run for the same month: each grant and each notification is an
 * advisory-locked check-then-insert, so a repeat reports the badges as
 * `skipped` and inserts nothing. The flip side is that a re-run only notifies
 * users it granted in that run — if a previous run inserted badges and then
 * failed before notifying, those users are not notified by the retry.
 */
export async function grantMonthlyLeaderboardBadges(
  // Injectable so the month-boundary derivation is testable deterministically,
  // matching the `now` convention used across lib/ (uuidv7, utcDayKey, …).
  now: Date = new Date()
): Promise<GrantMonthlyLeaderboardBadgesResult> {
  const { year, month } = getPreviousMonth(now);
  const range = getMonthRange(year, month);

  const achievementDefs = await db
    .select()
    .from(achievements)
    .where(eq(achievements.category, 'monthly_leaderboard'));

  if (achievementDefs.length === 0) {
    return { year, month, totalGranted: 0, totalSkipped: 0, notificationsSent: 0, results: [] };
  }

  const outcomes: ProcessedAchievement[] = [];
  for (const def of achievementDefs) {
    const outcome = await processAchievementDef(def, range, year, month);
    if (outcome) outcomes.push(outcome);
  }
  const results = outcomes.map((o) => o.summary);

  const notificationsSent = await sendGrantNotifications(
    groupGrantedBadgesByUser(outcomes.flatMap((o) => o.granted)),
    year,
    month
  );

  return {
    year,
    month,
    totalGranted: results.reduce((sum, r) => sum + r.granted, 0),
    totalSkipped: results.reduce((sum, r) => sum + r.skipped, 0),
    notificationsSent,
    results,
  };
}
