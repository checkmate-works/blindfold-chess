import type { CountryCode } from '@blindfold-chess/types';

import { CONTINENTS, type Continent, continentOf } from './continents';

export type CountryMembers = { country: CountryCode; count: number };
export type ContinentMembers = { continent: Continent; count: number };

export type MemberLocations = {
  /** Countries with at least one member, most members first. */
  countries: CountryMembers[];
  /** Every continent, most members first; those with none have a count of 0. */
  continents: ContinentMembers[];
  /** Members whose country is not known. */
  withoutCountry: number;
};

/**
 * Totals of `counts` by country and by continent; null is a member with no
 * country. A country may come up more than once.
 */
export function locateMembers(
  counts: Iterable<{ country: CountryCode | null; count: number }>
): MemberLocations {
  const byCountry = new Map<CountryCode, number>();
  const byContinent = new Map<Continent, number>(CONTINENTS.map((c) => [c, 0]));
  let withoutCountry = 0;
  for (const { country, count } of counts) {
    if (country === null) {
      withoutCountry += count;
      continue;
    }
    const continent = continentOf(country);
    byCountry.set(country, (byCountry.get(country) ?? 0) + count);
    byContinent.set(continent, (byContinent.get(continent) ?? 0) + count);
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
