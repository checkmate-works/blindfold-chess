// Per-domain schema slice — streaks (連続練習日数).
//
// The days a member practised (`user_activity_days`, the record the streak is
// counted from) and their streak settings (`user_streak_preferences`).
import { sql } from 'drizzle-orm';
import {
  boolean,
  check,
  date,
  index,
  pgTable,
  primaryKey,
  time,
  uuid,
  varchar,
} from 'drizzle-orm/pg-core';

import { createdAtOnly, timestamps } from './columns';

/**
 * Activity Days — one row per member per calendar day on which they finished
 * at least one practice.
 *
 * @description
 * The record the streak is counted from (`@/lib/streak/streak-display`). A
 * day is written when a practice earns a fresh Exp grant, in the same
 * transaction (`recordActivityDay`, called from `grantExp`); a second
 * practice on the same day hits the primary key and changes nothing. Grants
 * with a missing or unknown device time zone do not record a day; historical
 * results are not backfilled.
 *
 * @design The date is fixed when it is written, in the member's time zone
 *
 * `local_date` is the server's clock read in the time zone the member's device
 * reported with the request (`time_zone`). No date or time is ever taken from
 * the client. Fixing the date at write time means a later move between time
 * zones never shifts the past, which counting from `exp_events.created_at`
 * (an instant with no time zone) could not offer: that is why this table
 * exists instead of a query over `exp_events`. `time_zone` is kept to explain
 * a day that looks wrong, not to recompute it.
 *
 * @design Nothing is cached next to it
 *
 * The current and longest streak are counted from these rows on every read.
 * A stored count would have to be updated incrementally, and incremental
 * updates break on rows that arrive out of date order — a member flying west
 * records an earlier date after a later one — and on two devices finishing
 * near midnight in different time zones. A member has at most one row per
 * day, so the read stays small; add a cache only if it is measured to matter,
 * and recompute it from these rows rather than incrementing it.
 *
 * @design Append-only
 *
 * No code path updates or deletes a row. A challenge result that moderation
 * removes keeps its day: the member did practise then, only the score is
 * void. The rows go with the account through the FK's `ON DELETE CASCADE`
 * when it is purged.
 *
 * @design Private, server-only
 *
 * When someone practises says when they are awake and where they are, so no
 * client role reads the table: RLS is on with no policy and every privilege
 * is revoked (`drizzle/supabase/`). The FK to `auth.users` is defined in that
 * custom SQL, like the other user tables.
 */
export const userActivityDays = pgTable(
  'user_activity_days',
  {
    userId: uuid('user_id').notNull(), // references auth.users — FK defined in custom SQL
    localDate: date('local_date', { mode: 'string' }).notNull(),
    timeZone: varchar('time_zone', { length: 64 }).notNull(),
    ...createdAtOnly,
  },
  (table) => [primaryKey({ columns: [table.userId, table.localDate] })]
);

export type UserActivityDay = typeof userActivityDays.$inferSelect;

/**
 * Streak Preferences — a member's choices about the streak and its reminder.
 *
 * @description
 * One row per member who changed a setting; a member with no row gets
 * `STREAK_PREFERENCE_DEFAULTS` (`@blindfold-chess/features/streak`), which the
 * column defaults repeat for the row created on the first change. Read and
 * written through `@/lib/streak/preferences`.
 *
 * @design Its own table, not `notification_mutes`
 *
 * `notification_mutes` is one row per muted notification type and holds
 * nothing else. A reminder needs a time of day and the time zone to read it
 * in, and the display switch is not about notifications at all.
 *
 * @design The reminder needs its time and time zone
 *
 * `reminder_enabled` cannot be true without `reminder_local_time` and
 * `time_zone`, which the sending job reads together to decide whether it is
 * time (`streak_preferences_chk_reminder_complete`). The time is on the
 * sending job's 15-minute grid (`REMINDER_TIME_STEP_MINUTES`). `time_zone` is
 * the device's zone when the reminder was last saved; it is validated against
 * Postgres's own list (`pg_timezone_names`) before it is stored, because the
 * job reads it with `AT TIME ZONE`, and one name Postgres does not know would
 * fail the job's query for every member.
 *
 * @design `last_reminded_on` belongs to the sending job
 *
 * The scheduled local date of the last reminder claimed (possibly yesterday
 * when a late reminder crosses midnight). The job claims a day by
 * setting it before sending, so two overlapping runs, or a time that occurs
 * twice when the clocks go back, send one reminder at most. Settings writes
 * never touch it.
 *
 * @design Private, server-only
 *
 * Same grants and RLS as `user_activity_days`. Deleted when the account is
 * deleted, not at the purge 30 days later, so a deleted account stops getting
 * reminders at once (`cleanUpDeletedAccount`).
 */
export const userStreakPreferences = pgTable(
  'user_streak_preferences',
  {
    userId: uuid('user_id').primaryKey(), // references auth.users — FK defined in custom SQL
    displayEnabled: boolean('display_enabled').notNull().default(true),
    reminderEnabled: boolean('reminder_enabled').notNull().default(false),
    reminderLocalTime: time('reminder_local_time'),
    timeZone: varchar('time_zone', { length: 64 }),
    lastRemindedOn: date('last_reminded_on', { mode: 'string' }),
    ...timestamps,
  },
  (table) => [
    index('idx_user_streak_preferences_reminder')
      .on(table.userId)
      .where(sql`${table.reminderEnabled}`),
    check(
      'streak_preferences_chk_reminder_complete',
      sql`NOT ${table.reminderEnabled} OR (${table.reminderLocalTime} IS NOT NULL AND ${table.timeZone} IS NOT NULL)`
    ),
    check(
      'streak_preferences_chk_reminder_step',
      sql`${table.reminderLocalTime} IS NULL OR (EXTRACT(MINUTE FROM ${table.reminderLocalTime})::int % 15 = 0 AND EXTRACT(SECOND FROM ${table.reminderLocalTime}) = 0)`
    ),
  ]
);

export type UserStreakPreferences = typeof userStreakPreferences.$inferSelect;
