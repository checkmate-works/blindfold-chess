import { type StreakDisplay, computeStreak } from '@blindfold-chess/features/streak';
import { eq, sql } from 'drizzle-orm';
import 'server-only';

import { db, userActivityDays } from '@/lib/db';

import { readStreakSettings } from './preferences';
import { knownTimeZone } from './time-zone';

/**
 * The member's streak as their screens show it, or null when they turned the
 * streak off.
 *
 * "Today" is read in the time zone the viewer's device reports now, because
 * that is the day the member is living in; a missing or unknown zone falls
 * back to the zone saved with their reminder, then to UTC. It is computed by
 * the database, like the practice days themselves, so both sides use the same
 * clock and the same time zone data.
 *
 * Counted from every practice day on each call, with no stored count (see
 * `user_activity_days` for why): a member has at most one row per day.
 */
export async function getStreakDisplay(
  userId: string,
  requestedTimeZone: string | null
): Promise<StreakDisplay> {
  const settings = await readStreakSettings(userId);
  if (!settings.displayEnabled) return null;

  const zone = (await knownTimeZone(requestedTimeZone)) ?? settings.timeZone ?? 'UTC';

  const [days, [today]] = await Promise.all([
    db
      .select({ localDate: userActivityDays.localDate })
      .from(userActivityDays)
      .where(eq(userActivityDays.userId, userId)),
    db.execute(sql`select to_char((now() AT TIME ZONE ${zone})::date, 'YYYY-MM-DD') as today`),
  ]);

  return computeStreak(
    days.map((day) => day.localDate),
    String(today.today)
  );
}
