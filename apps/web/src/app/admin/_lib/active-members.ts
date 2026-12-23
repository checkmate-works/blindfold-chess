/**
 * Arithmetic behind the dashboard's daily active members and their map, free
 * of database imports so the client components can use the types.
 */
import { type TimeZoneDays, summarizeTimeZoneCountries } from '@blindfold-chess/features/streak';
import type { CountryCode } from '@blindfold-chess/types';

import { CONTINENTS, type Continent, continentOf } from './continents';
import { type MetricSeries, type PeriodRange, posterSeries } from './kpi-math';

/** A day on which a member practised, with the time zone of their device. */
export type ActivityDay = { date: string; userId: string; timeZone: string };

/**
 * Daily active members as a {@link MetricSeries}: each day's value is the
 * members who practised that day, the total the distinct members across the
 * period, and `avgPerDay` the average DAU.
 *
 * Practice days are on record only from `recordsSince`. Days before it are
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
  /** Members who practised only in time zones with no country, such as `Etc/UTC`. */
  withoutCountry: number;
};

/**
 * Where the members active in `period` are. Each member counts once, in the
 * country of most of their practice days in the period (the more recent one
 * on a tie), so the countries and the members without one add up to the
 * period's active members even when somebody travels.
 */
export function locateActiveMembers(
  rows: readonly ActivityDay[],
  period: PeriodRange
): ActiveMemberLocations {
  const zonesByUser = new Map<string, Map<string, TimeZoneDays>>();
  for (const { date, userId, timeZone } of rows) {
    if (date < period.startDate || date > period.endDate) continue;
    const zones = zonesByUser.get(userId) ?? new Map<string, TimeZoneDays>();
    zonesByUser.set(userId, zones);
    const zone = zones.get(timeZone);
    zones.set(timeZone, {
      timeZone,
      days: (zone?.days ?? 0) + 1,
      recentDays: (zone?.recentDays ?? 0) + 1,
      firstDate: zone && zone.firstDate < date ? zone.firstDate : date,
      lastDate: zone && zone.lastDate > date ? zone.lastDate : date,
    });
  }

  const byCountry = new Map<CountryCode, number>();
  const byContinent = new Map<Continent, number>(CONTINENTS.map((c) => [c, 0]));
  let withoutCountry = 0;
  for (const zones of zonesByUser.values()) {
    const { primary } = summarizeTimeZoneCountries([...zones.values()]);
    if (primary === null) {
      withoutCountry += 1;
      continue;
    }
    const continent = continentOf(primary);
    byCountry.set(primary, (byCountry.get(primary) ?? 0) + 1);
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
