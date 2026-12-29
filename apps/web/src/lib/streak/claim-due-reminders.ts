import { type SQL, sql } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { isLiveProfile } from '@/lib/db/profile-select';
import { profiles } from '@/lib/db/schema';
import type { DbTxOrDb } from '@/lib/db/types';

/**
 * How long after the chosen time a reminder may still go out. Long enough to
 * survive a few missed runs of the 15-minute job, short enough that turning
 * the reminder on in the evening for 07:00 does not send one at once.
 */
const SEND_WINDOW = '59 minutes';

/**
 * Members claimed per run. The rest stay due and are taken by the next runs
 * inside {@link SEND_WINDOW}, so one run never outgrows the function timeout.
 */
const CLAIM_LIMIT = 2_000;

/**
 * Claims the most recent scheduled reminder for each member it is due for
 * and returns their IDs. Due means: the reminder is on; in the member's saved time zone it is
 * at or up to {@link SEND_WINDOW} past their chosen time; they have not
 * practised on its scheduled date; and that date has not been claimed.
 * Deleted and banned members are left out (`isLiveProfile`; a deleted member's settings are deleted too,
 * but a failed cleanup step must not mean another push), as are members with
 * no device to send to, whose day is left unclaimed for when they add one.
 *
 * The scheduled date can be yesterday when a late-evening run was missed.
 * Both the activity check and the claim use that date, not the execution date.
 * Local wall-clock arithmetic also lets a skipped spring-forward time run
 * within the window; a repeated autumn time is already claimed. The claim
 * date only advances, so switching zones cannot reclaim an older date.
 *
 * @design Claimed before sending, so at most one a day
 *
 * The claim and the check are one `UPDATE ... RETURNING`, and
 * `FOR UPDATE SKIP LOCKED` keeps an overlapping run from taking the same
 * rows. A send that fails after the claim is not retried: a missed reminder
 * costs less than two in one day, and nothing about the streak depends on
 * it.
 */
export async function claimDueReminders(
  executor: DbTxOrDb = db,
  instant: SQL = sql`now()`
): Promise<string[]> {
  const rows = await executor.execute<{ user_id: string }>(sql`
    WITH due AS (
      SELECT p.user_id, scheduled.at::date AS scheduled_date
      FROM user_streak_preferences p
      CROSS JOIN LATERAL (
        SELECT (${instant} AT TIME ZONE p.time_zone) AS local_now
      ) clock
      CROSS JOIN LATERAL (
        SELECT clock.local_now::date + p.reminder_local_time
          - CASE WHEN clock.local_now::time < p.reminder_local_time
              THEN interval '1 day' ELSE interval '0' END AS at
      ) scheduled
      WHERE p.reminder_enabled
        AND clock.local_now - scheduled.at
          BETWEEN interval '0' AND ${SEND_WINDOW}::interval
        AND (p.last_reminded_on IS NULL OR p.last_reminded_on < scheduled.at::date)
        AND NOT EXISTS (
          SELECT 1 FROM user_activity_days d
          WHERE d.user_id = p.user_id
            AND d.local_date = scheduled.at::date
        )
        AND EXISTS (
          SELECT 1 FROM ${profiles}
          WHERE ${profiles.id} = p.user_id AND ${isLiveProfile()}
        )
        AND EXISTS (SELECT 1 FROM push_tokens t WHERE t.user_id = p.user_id)
      LIMIT ${CLAIM_LIMIT}
      FOR UPDATE OF p SKIP LOCKED
    )
    UPDATE user_streak_preferences p
    SET last_reminded_on = due.scheduled_date, updated_at = now()
    FROM due
    WHERE p.user_id = due.user_id
    RETURNING p.user_id
  `);
  return Array.from(rows, (row) => row.user_id);
}
