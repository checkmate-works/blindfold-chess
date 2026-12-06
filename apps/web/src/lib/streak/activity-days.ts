import { eq, sql } from 'drizzle-orm';

import { userActivityDays, userStreakPreferences } from '@/lib/db/schema';
import type { DbTx } from '@/lib/db/types';

import { knownTimeZone } from './time-zone';

/**
 * The zone a practice day is dated in when the request carried none Postgres
 * knows and the member never saved one with a reminder.
 */
const FALLBACK_TIME_ZONE = 'UTC';

/**
 * Records today as a practice day for `userId`, inside the caller's
 * transaction.
 *
 * Called by `grantExp` only when it inserted a fresh grant, so what counts as
 * practice is a finished challenge, free-play run (puzzles included) or AI
 * game that earned Exp, on the web or in the app. A replayed save — the AI
 * game result page re-sends its report every time it is opened — finds its
 * grant already there and never reaches this, so revisiting yesterday's
 * result does not make today a practice day.
 *
 * The date is the database's clock read in the request's time zone, never a
 * date from the client (see `user_activity_days`). A missing or unknown zone
 * falls back to the zone saved with the member's reminder, then to UTC.
 * Idempotent per day through the primary key.
 */
export async function recordActivityDay(
  tx: DbTx,
  userId: string,
  requestedTimeZone: string | null
): Promise<void> {
  const zone =
    (await knownTimeZone(requestedTimeZone, tx)) ??
    (await savedTimeZone(tx, userId)) ??
    FALLBACK_TIME_ZONE;

  await tx
    .insert(userActivityDays)
    .values({
      userId,
      localDate: sql`(now() AT TIME ZONE ${zone})::date`,
      timeZone: zone,
    })
    .onConflictDoNothing();
}

/** The zone saved with the member's reminder settings, if any. */
async function savedTimeZone(tx: DbTx, userId: string): Promise<string | null> {
  const [row] = await tx
    .select({ timeZone: userStreakPreferences.timeZone })
    .from(userStreakPreferences)
    .where(eq(userStreakPreferences.userId, userId))
    .limit(1);
  return row?.timeZone ?? null;
}
