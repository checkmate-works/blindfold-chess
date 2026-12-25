/**
 * Arithmetic behind the dashboard's daily active members and their map, free
 * of database imports so the client components can use the types.
 */
import { type TimeZoneDays, summarizeTimeZoneCountries } from '@blindfold-chess/features/streak';
import type { CountryCode } from '@blindfold-chess/types';

import { CONTINENTS, type Continent, continentOf } from './continents';
import { type MetricSeries, type PeriodRange, posterSeries } from './kpi-math';

/**
 * A day on which a member was active, with the time zone that places them:
 * the device's on a practice day, the one of their latest practice day on a
 * day known only from contributions, null for a member who never practised.
 */
export type ActivityDay = { date: string; userId: string; timeZone: string | null };

/**
 * An {@link ActivityDay} that remembers what made the member active: a
 * finished practice, a contribution (a post, comment, like and the like), or
 * both.
 *
 * Both flags are kept because one day can have both, and it then counts as a
 * practice day and as a contribution day. A single "kind" would have to drop
 * one of them, and the member's days could no longer be counted by either.
 */
export type MemberActivityDay = ActivityDay & { practised: boolean; contributed: boolean };

/**
 * One row per member and day out of practice days and contribution days
 * (posts, comments, likes and the like), flagged with which of the two it
 * was. A day in both takes the time zone of the practice row, which was
 * reported that day rather than carried over.
 */
export function mergeActivityDays(
  practiceDays: readonly ActivityDay[],
  contributionDays: readonly ActivityDay[]
): MemberActivityDay[] {
  const byMemberDay = new Map<string, MemberActivityDay>();
  const keyOf = (day: ActivityDay) => `${day.userId} ${day.date}`;
  for (const day of practiceDays) {
    byMemberDay.set(keyOf(day), { ...day, practised: true, contributed: false });
  }
  for (const day of contributionDays) {
    const merged = byMemberDay.get(keyOf(day)) ?? { ...day, practised: false };
    byMemberDay.set(keyOf(day), { ...merged, contributed: true });
  }
  return [...byMemberDay.values()];
}

/**
 * Daily active members as a {@link MetricSeries}: each day's value is the
 * members active that day, the total the distinct members across the
 * period, and `avgPerDay` the average DAU.
 *
 * Practice days are on record only from `recordsSince`, and `rows` must hold
 * no day before it. Those days are
 * unknown rather than zero, so they are left out of the chart and of the
 * average, and a previous period that reaches back past it is dropped: the
 * change from a partly recorded period would read as growth.
 */
export function activeMemberSeries(
  rows: readonly ActivityDay[],
  period: PeriodRange,
  previous: PeriodRange,
  recordsSince: string | null
): MetricSeries {
  const series = posterSeries(rows, period, previous);
  if (recordsSince === null) return series;

  const daily = series.daily.filter((d) => d.date >= recordsSince);
  const isComparable = previous.startDate >= recordsSince;
  return {
    total: series.total,
    previousTotal: isComparable ? series.previousTotal : 0,
    avgPerDay: daily.length === 0 ? 0 : daily.reduce((sum, d) => sum + d.count, 0) / daily.length,
    daily,
    previousDaily: isComparable ? series.previousDaily : [],
  };
}

export type CountryMembers = { country: CountryCode; count: number };
export type ContinentMembers = { continent: Continent; count: number };

export type ActiveMemberLocations = {
  /** Countries with at least one active member, most members first. */
  countries: CountryMembers[];
  /** Every continent, most members first; those with none have a count of 0. */
  continents: ContinentMembers[];
  /**
   * Members with no country: they never practised, so no time zone is known,
   * or only in zones without one, such as `Etc/UTC`.
   */
  withoutCountry: number;
};

/**
 * The country each member active in `period` is counted in: that of most of
 * their active days in the period (the more recent one on a tie), or null
 * when none of those days has a country.
 */
export function placeActiveMembers(
  rows: readonly ActivityDay[],
  period: PeriodRange
): Map<string, CountryCode | null> {
  const zonesByUser = new Map<string, Map<string, TimeZoneDays>>();
  for (const { date, userId, timeZone } of rows) {
    if (date < period.startDate || date > period.endDate) continue;
    const zones = zonesByUser.get(userId) ?? new Map<string, TimeZoneDays>();
    zonesByUser.set(userId, zones);
    if (timeZone === null) continue;
    const zone = zones.get(timeZone);
    zones.set(timeZone, {
      timeZone,
      days: (zone?.days ?? 0) + 1,
      recentDays: (zone?.recentDays ?? 0) + 1,
      firstDate: zone && zone.firstDate < date ? zone.firstDate : date,
      lastDate: zone && zone.lastDate > date ? zone.lastDate : date,
    });
  }
  return new Map(
    [...zonesByUser].map(([userId, zones]) => [
      userId,
      summarizeTimeZoneCountries([...zones.values()]).primary,
    ])
  );
}

/**
 * Where the members active in `period` are. Each member counts once
 * ({@link placeActiveMembers}), so the countries and the members without one
 * add up to the period's active members even when somebody travels.
 */
export function locateActiveMembers(
  rows: readonly ActivityDay[],
  period: PeriodRange
): ActiveMemberLocations {
  const byCountry = new Map<CountryCode, number>();
  const byContinent = new Map<Continent, number>(CONTINENTS.map((c) => [c, 0]));
  let withoutCountry = 0;
  for (const country of placeActiveMembers(rows, period).values()) {
    if (country === null) {
      withoutCountry += 1;
      continue;
    }
    const continent = continentOf(country);
    byCountry.set(country, (byCountry.get(country) ?? 0) + 1);
    byContinent.set(continent, (byContinent.get(continent) ?? 0) + 1);
  }

  return {
    countries: [...byCountry]
      .map(([country, count]) => ({ country, count }))
      .sort((a, b) => b.count - a.count || (a.country < b.country ? -1 : 1)),
    continents: [...byContinent]
      .map(([continent, count]) => ({ continent, count }))
      .sort((a, b) => b.count - a.count),
    withoutCountry,
  };
}
