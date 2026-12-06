import { sql } from 'drizzle-orm';

import { userActivityDays } from '@/lib/db/schema';
import type { DbTx } from '@/lib/db/types';

import { knownTimeZone } from './time-zone';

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
 * skips the day without affecting the Exp grant. Neither UTC nor reminder
 * settings can establish where this practice happened. Existing results are
 * not backfilled: only fresh grants with a known request zone count.
 * Idempotent per day through the primary key.
 */
export async function recordActivityDay(
  tx: DbTx,
  userId: string,
  requestedTimeZone: string | null
): Promise<void> {
  const zone = await knownTimeZone(requestedTimeZone, tx);
  if (zone === null) return;

  await tx
    .insert(userActivityDays)
    .values({
      userId,
      localDate: sql`(now() AT TIME ZONE ${zone})::date`,
      timeZone: zone,
    })
    .onConflictDoNothing();
}

