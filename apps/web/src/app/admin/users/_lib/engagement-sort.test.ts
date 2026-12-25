import { describe, expect, it } from 'vitest';

import { nextEngagementSort, parseEngagementSort } from './engagement-sort';

describe('parseEngagementSort', () => {
  it('sorts by active days, most first, when the URL names no sort', () => {
    expect(parseEngagementSort('', '')).toEqual({ key: 'activeDays', direction: 'desc' });
  });

  it('reads a column and a direction', () => {
    expect(parseEngagementSort('expEarned', 'asc')).toEqual({ key: 'expEarned', direction: 'asc' });
  });

  it('falls back to active days for an unknown column', () => {
    expect(parseEngagementSort('username', 'desc').key).toBe('activeDays');
  });

  it('is descending for any direction other than asc', () => {
    expect(parseEngagementSort('lastActive', 'up').direction).toBe('desc');
  });
});

describe('nextEngagementSort', () => {
  it('starts another column in descending order', () => {
    expect(nextEngagementSort({ key: 'activeDays', direction: 'asc' }, 'expEarned')).toEqual({
      key: 'expEarned',
      direction: 'desc',
    });
  });

  it('reverses the direction of the column already sorted by', () => {
    const descending = { key: 'expEarned', direction: 'desc' } as const;
    const ascending = { key: 'expEarned', direction: 'asc' } as const;

    expect(nextEngagementSort(descending, 'expEarned')).toEqual(ascending);
    expect(nextEngagementSort(ascending, 'expEarned')).toEqual(descending);
  });
});
