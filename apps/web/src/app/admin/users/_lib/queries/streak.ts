import {
  type LocalDate,
  RECENT_PRACTICE_DAYS,
  type TimeZoneCountrySummary,
  type TimeZoneDays,
  computeStreak,
  summarizeTimeZoneCountries,
} from '@blindfold-chess/features/streak';
import { type SQL, count, eq, inArray, sql } from 'drizzle-orm';
import 'server-only';

import { db, pushTokens, userActivityDays, userStreakPreferences } from '@/lib/db';
import type { DbTxOrDb } from '@/lib/db/types';

/** One member's streak as the admin screens show it. */
export type StreakSnapshot = {
  current: number;
  longest: number;
  /** Days on record with at least one practice. */
  practiceDays: number;
  lastPracticeDate: LocalDate;
  /** "Today" the current streak is counted against, in {@link StreakSnapshot.timeZone}. */
  today: LocalDate;
  timeZone: string;
};

/**
 * The streak of each listed member who has practised at least once. Members
 * with no practice day are absent from the map: their streak is 0.
 *
 * Counted with `computeStreak`, the function the member's own screens use, so
 * the numbers here are the ones the member sees. Only "today" differs: the
 * app reads it in the zone the member's device reports with the request,
 * which an admin page does not have. Here it is read in the zone saved with
 * the reminder, else the zone of the member's latest practice day, else UTC.
 * Near midnight the two can disagree by a day, which can show a streak one
 * day shorter than the member sees.
 *
 * Reads only; nothing here writes a practice day. `user_activity_days` is
 * append-only and the streak must not be something anyone sets by hand.
 */
export async function fetchStreakSnapshots(
  userIds: readonly string[],
  executor: DbTxOrDb = db,
  instant: SQL = sql`now()`
): Promise<Map<string, StreakSnapshot>> {
  if (userIds.length === 0) return new Map();

  const zone = sql<string>`coalesce(
    ${userStreakPreferences.timeZone},
    (array_agg(${userActivityDays.timeZone} ORDER BY ${userActivityDays.localDate} DESC))[1],
    'UTC'
  )`;
  const rows = await executor
    .select({
      userId: userActivityDays.userId,
      dates: sql<
        LocalDate[]
      >`array_agg(to_char(${userActivityDays.localDate}, 'YYYY-MM-DD') ORDER BY ${userActivityDays.localDate})`,
      timeZone: zone,
      today: sql<LocalDate>`to_char((${instant} AT TIME ZONE ${zone})::date, 'YYYY-MM-DD')`,
    })
    .from(userActivityDays)
    .leftJoin(userStreakPreferences, eq(userStreakPreferences.userId, userActivityDays.userId))
    .where(inArray(userActivityDays.userId, [...userIds]))
    .groupBy(userActivityDays.userId, userStreakPreferences.timeZone);

  return new Map(
    rows.map((row) => {
      const { current, longest } = computeStreak(row.dates, row.today);
      return [
        row.userId,
        {
          current,
          longest,
          practiceDays: row.dates.length,
          lastPracticeDate: row.dates[row.dates.length - 1],
          today: row.today,
          timeZone: row.timeZone,
        },
      ];
    })
  );
}

/**
 * Where each listed member's practice days place them, from the time zone
 * their device reported with each day. Members with no practice day are
 * absent from the map.
 *
 * This is the clock a device follows, not a verified location, but unlike the
 * country on the profile it is not something the member types in.
 */
export async function fetchTimeZoneCountries(
  userIds: readonly string[],
  executor: DbTxOrDb = db
): Promise<Map<string, TimeZoneCountrySummary>> {
  if (userIds.length === 0) return new Map();

  const d = userActivityDays;
  const ranked = executor.$with('ranked').as(
    executor
      .select({
        userId: d.userId,
        timeZone: d.timeZone,
        localDate: d.localDate,
        recency:
          sql<number>`row_number() OVER (PARTITION BY ${d.userId} ORDER BY ${d.localDate} DESC)`.as(
            'recency'
          ),
      })
      .from(d)
      .where(inArray(d.userId, [...userIds]))
  );
  const rows = await executor
    .with(ranked)
    .select({
      userId: ranked.userId,
      timeZone: ranked.timeZone,
      days: sql<number>`count(*)::int`,
      recentDays: sql<number>`(count(*) FILTER (WHERE ${ranked.recency} <= ${RECENT_PRACTICE_DAYS}))::int`,
      firstDate: sql<LocalDate>`to_char(min(${ranked.localDate}), 'YYYY-MM-DD')`,
      lastDate: sql<LocalDate>`to_char(max(${ranked.localDate}), 'YYYY-MM-DD')`,
    })
    .from(ranked)
    .groupBy(ranked.userId, ranked.timeZone);

  const zonesByUser = new Map<string, TimeZoneDays[]>();
  for (const { userId, ...zone } of rows) {
    const zones = zonesByUser.get(userId);
    if (zones) zones.push(zone);
    else zonesByUser.set(userId, [zone]);
  }
  return new Map(
    [...zonesByUser].map(([userId, zones]) => [userId, summarizeTimeZoneCountries(zones)])
  );
}

/** A member's stored streak settings, as the sending job reads them. */
export type StreakPreferencesSnapshot = {
  displayEnabled: boolean;
  reminderEnabled: boolean;
  /** `HH:MM`, or null when no reminder time was ever saved. */
  reminderTime: string | null;
  timeZone: string | null;
  /** The scheduled date of the last reminder the job claimed. */
  lastRemindedOn: LocalDate | null;
};

export type UserStreakDetail = {
  /** Null when the member has never practised. */
  snapshot: StreakSnapshot | null;
  /** Null when the member never changed a setting (the defaults apply). */
  preferences: StreakPreferencesSnapshot | null;
  /** Devices registered for push; a reminder needs at least one. */
  pushDeviceCount: number;
  /** Null when the member has never practised. */
  countries: TimeZoneCountrySummary | null;
};

/** Everything the user-detail page shows about one member's streak and reminder. */
export async function fetchUserStreakDetail(userId: string): Promise<UserStreakDetail> {
  const [snapshots, [preferences], [devices], countries] = await Promise.all([
    fetchStreakSnapshots([userId]),
    db
      .select({
        displayEnabled: userStreakPreferences.displayEnabled,
        reminderEnabled: userStreakPreferences.reminderEnabled,
        reminderTime: sql<
          string | null
        >`to_char(${userStreakPreferences.reminderLocalTime}, 'HH24:MI')`,
        timeZone: userStreakPreferences.timeZone,
        lastRemindedOn: userStreakPreferences.lastRemindedOn,
      })
      .from(userStreakPreferences)
      .where(eq(userStreakPreferences.userId, userId))
      .limit(1),
    db.select({ count: count() }).from(pushTokens).where(eq(pushTokens.userId, userId)),
    fetchTimeZoneCountries([userId]),
  ]);

  return {
    snapshot: snapshots.get(userId) ?? null,
    preferences: preferences ?? null,
    pushDeviceCount: devices?.count ?? 0,
    countries: countries.get(userId) ?? null,
  };
}

/** Counts over the streak settings of a set of members. */
export type StreakSettingsCounts = {
  reminderEnabled: number;
  /** Reminder on but no device registered, so nothing can be sent. */
  reminderWithoutDevice: number;
  displayDisabled: number;
};

/** {@link StreakSettingsCounts} for the listed members. */
export async function fetchStreakSettingsCounts(
  userIds: readonly string[]
): Promise<StreakSettingsCounts> {
  if (userIds.length === 0) {
    return { reminderEnabled: 0, reminderWithoutDevice: 0, displayDisabled: 0 };
  }
  const p = userStreakPreferences;
  const [row] = await db
    .select({
      reminderEnabled: sql<number>`(count(*) FILTER (WHERE ${p.reminderEnabled}))::int`,
      reminderWithoutDevice: sql<number>`(count(*) FILTER (WHERE ${p.reminderEnabled}
        AND NOT EXISTS (SELECT 1 FROM ${pushTokens} WHERE ${pushTokens.userId} = ${p.userId})))::int`,
      displayDisabled: sql<number>`(count(*) FILTER (WHERE NOT ${p.displayEnabled}))::int`,
    })
    .from(p)
    .where(inArray(p.userId, [...userIds]));
  return row;
}
