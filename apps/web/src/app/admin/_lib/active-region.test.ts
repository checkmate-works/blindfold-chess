import { describe, expect, it } from 'vitest';

import {
  type ActiveRegion,
  activeMembersHref,
  formatActiveMembersFilter,
  isInRegion,
  parseActiveMembersFilter,
} from './active-region';

const period = { startDate: '2026-11-26', endDate: '2026-12-23' };

describe('parseActiveMembersFilter', () => {
  it.each<ActiveRegion>(['JP', 'northAmerica', 'none', 'all'])(
    'reads back a filter on %s',
    (region) => {
      const filter = { period, region };
      expect(parseActiveMembersFilter(formatActiveMembersFilter(filter))).toEqual(filter);
    }
  );

  it.each([
    '',
    'JP',
    '2026-11-26..2026-12-23',
    '2026-11-26..2026-02-31.JP',
    '2026-11-26..2026-12-23.atlantis',
  ])('rejects %j', (value) => {
    expect(parseActiveMembersFilter(value)).toBeNull();
  });
});

describe('isInRegion', () => {
  it('finds a member in their country and its continent only', () => {
    expect(isInRegion('JP', 'JP')).toBe(true);
    expect(isInRegion('JP', 'asia')).toBe(true);
    expect(isInRegion('JP', 'KR')).toBe(false);
    expect(isInRegion('JP', 'europe')).toBe(false);
    expect(isInRegion('JP', 'none')).toBe(false);
  });

  it('finds a member without a country only under none', () => {
    expect(isInRegion(null, 'none')).toBe(true);
    expect(isInRegion(null, 'asia')).toBe(false);
  });

  it('finds every member under all, with or without a country', () => {
    expect(isInRegion('JP', 'all')).toBe(true);
    expect(isInRegion(null, 'all')).toBe(true);
  });
});

describe('activeMembersHref', () => {
  it('links to the users list with one parameter', () => {
    expect(activeMembersHref({ period, region: 'JP' })).toBe(
      '/admin/users?active=2026-11-26..2026-12-23.JP'
    );
  });
});
