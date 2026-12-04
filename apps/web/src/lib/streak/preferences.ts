import {
  STREAK_PREFERENCE_DEFAULTS,
  type StreakSettings,
  parseReminderTime,
} from '@blindfold-chess/features/streak';
import { eq, sql } from 'drizzle-orm';
import 'server-only';

import { db, userStreakPreferences } from '@/lib/db';

import { knownTimeZone } from './time-zone';

export type StoredStreakSettings = StreakSettings & {
  /** The device zone saved with the reminder, or null. */
  timeZone: string | null;
};

/**
 * A member's streak settings: their row, or the defaults when they never
 * changed one (see `user_streak_preferences`).
 */
export async function readStreakSettings(userId: string): Promise<StoredStreakSettings> {
  const [row] = await db
    .select({
      displayEnabled: userStreakPreferences.displayEnabled,
      reminderEnabled: userStreakPreferences.reminderEnabled,
      reminderLocalTime: userStreakPreferences.reminderLocalTime,
      timeZone: userStreakPreferences.timeZone,
    })
    .from(userStreakPreferences)
    .where(eq(userStreakPreferences.userId, userId))
    .limit(1);

  if (!row) {
    return { ...STREAK_PREFERENCE_DEFAULTS, reminderTime: null, timeZone: null };
  }
  return {
    displayEnabled: row.displayEnabled,
    reminderEnabled: row.reminderEnabled,
    reminderTime: parseReminderTime(row.reminderLocalTime),
    timeZone: row.timeZone,
  };
}

/** Shows or hides the streak on every screen. Recording continues either way. */
export async function writeStreakDisplay(userId: string, displayEnabled: boolean): Promise<void> {
  await db
    .insert(userStreakPreferences)
    .values({ userId, displayEnabled })
    .onConflictDoUpdate({
      target: userStreakPreferences.userId,
      set: { displayEnabled, updatedAt: sql`now()` },
    });
}

export type ReminderUpdate =
  { enabled: false } | { enabled: true; time: unknown; timeZone: unknown };

export type ReminderUpdateResult =
  { ok: true } | { ok: false; error: 'invalid_time' | 'invalid_time_zone' };

/**
 * Turns the reminder on at a time of day in the device's time zone, or off.
 *
 * Turning it off keeps the time and zone, so turning it on again from the
 * same screen offers the time chosen before. Turning it on validates both:
 * the time must sit on the reminder grid and the zone must be one Postgres
 * knows, since the reminder job reads it with `AT TIME ZONE`. Never touches
 * `last_reminded_on`, which belongs to the job.
 */
export async function writeStreakReminder(
  userId: string,
  update: ReminderUpdate
): Promise<ReminderUpdateResult> {
  if (!update.enabled) {
    await db
      .insert(userStreakPreferences)
      .values({ userId, reminderEnabled: false })
      .onConflictDoUpdate({
        target: userStreakPreferences.userId,
        set: { reminderEnabled: false, updatedAt: sql`now()` },
      });
    return { ok: true };
  }

  const time = parseReminderTime(update.time);
  if (!time) return { ok: false, error: 'invalid_time' };
  const timeZone = await knownTimeZone(update.timeZone);
  if (!timeZone) return { ok: false, error: 'invalid_time_zone' };

  const values = { reminderEnabled: true, reminderLocalTime: time, timeZone };
  await db
    .insert(userStreakPreferences)
    .values({ userId, ...values })
    .onConflictDoUpdate({
      target: userStreakPreferences.userId,
      set: { ...values, updatedAt: sql`now()` },
    });
  return { ok: true };
}

/**
 * Deletes the member's streak settings, at account deletion: a deleted
 * account must stop getting reminders at once, not at the purge 30 days
 * later. The practice days are left to the purge's cascade with the rest of
 * the private data.
 */
export async function deleteStreakSettings(userId: string): Promise<void> {
  await db.delete(userStreakPreferences).where(eq(userStreakPreferences.userId, userId));
}
