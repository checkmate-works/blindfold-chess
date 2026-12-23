/**
 * The "active members of a region" filter of the users list, which the
 * dashboard's map, continents and countries link to.
 *
 * One URL value holds the period and the region
 * (`2026-11-26..2026-12-23.JP`), because neither filters anything alone.
 */
import type { CountryCode } from '@blindfold-chess/types';

import { CONTINENTS, type Continent, continentOf } from './continents';
import { dateKeyOr } from './date-utils';
import type { PeriodRange } from './kpi-math';

/** Members whose time zone gives no country; see `ActiveMemberLocations.withoutCountry`. */
export const NO_COUNTRY = 'none';

/** A country, a continent, or {@link NO_COUNTRY}. */
export type ActiveRegion = CountryCode | Continent | typeof NO_COUNTRY;

export type ActiveMembersFilter = { period: PeriodRange; region: ActiveRegion };

export function formatActiveMembersFilter({ period, region }: ActiveMembersFilter): string {
  return `${period.startDate}..${period.endDate}.${region}`;
}

/** Null for a value that is no such filter, such as a truncated link. */
export function parseActiveMembersFilter(value: string): ActiveMembersFilter | null {
  const match = /^([\d-]+)\.\.([\d-]+)\.(\w+)$/.exec(value);
  if (!match) return null;
  const [, startDate, endDate, region] = match;
  const isRegion = region === NO_COUNTRY || isContinent(region) || /^[A-Z]{2}$/.test(region);
  if (!isRegion || !dateKeyOr(startDate, '') || !dateKeyOr(endDate, '')) return null;
  return { period: { startDate, endDate }, region: region as ActiveRegion };
}

export function isContinent(region: string): region is Continent {
  return (CONTINENTS as readonly string[]).includes(region);
}

/** Whether a member placed in `country` (null: nowhere) is counted in `region`. */
export function isInRegion(country: CountryCode | null, region: ActiveRegion): boolean {
  if (country === null) return region === NO_COUNTRY;
  return country === region || continentOf(country) === region;
}

/** The users list showing the members the dashboard counts for `filter`. */
export function activeMembersHref(filter: ActiveMembersFilter): string {
  return `/admin/users?${new URLSearchParams({ active: formatActiveMembersFilter(filter) })}`;
}
