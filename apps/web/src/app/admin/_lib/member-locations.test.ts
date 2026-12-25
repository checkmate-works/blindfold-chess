import { describe, expect, it } from 'vitest';

import { locateMembers } from './member-locations';

describe('locateMembers', () => {
  it('totals countries and continents, and keeps members without a country apart', () => {
    const { countries, continents, withoutCountry } = locateMembers([
      { country: 'US', count: 2 },
      { country: null, count: 7 },
      { country: 'JP', count: 5 },
      { country: 'IN', count: 1 },
    ]);
    expect(countries).toEqual([
      { country: 'JP', count: 5 },
      { country: 'US', count: 2 },
      { country: 'IN', count: 1 },
    ]);
    expect(continents.slice(0, 2)).toEqual([
      { continent: 'asia', count: 6 },
      { continent: 'northAmerica', count: 2 },
    ]);
    expect(withoutCountry).toBe(7);
  });
});
