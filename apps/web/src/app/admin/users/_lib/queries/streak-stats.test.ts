import { describe, expect, it } from 'vitest';

import { makeAuthUser } from '../__test-helpers__/admin-users-mocks';
import type { StreakSnapshot } from './streak';
import { STREAK_BUCKETS, aggregateStreakStats, resolveStreakBucket } from './streak-stats';

const NO_SETTINGS = { reminderEnabled: 0, reminderWithoutDevice: 0, displayDisabled: 0 };

function snapshot(overrides: Partial<StreakSnapshot>): StreakSnapshot {
  return {
    current: 0,
    longest: 0,
    practiceDays: 1,
    lastPracticeDate: '2026-12-01',
    today: '2026-12-06',
    timeZone: 'Asia/Tokyo',
    ...overrides,
  };
}

describe('resolveStreakBucket', () => {
  it.each([
    [0, '0'],
    [1, '1'],
    [2, '2'],
    [3, '3-6'],
    [6, '3-6'],
    [7, '7-13'],
    [13, '7-13'],
    [14, '14-29'],
    [29, '14-29'],
    [30, '30plus'],
    [400, '30plus'],
  ])('puts a streak of %i in the %s band', (current, bucket) => {
    expect(resolveStreakBucket(current)).toBe(bucket);
  });
});

describe('aggregateStreakStats', () => {
  it('returns every band in order, even with no members', () => {
    const { buckets } = aggregateStreakStats([], new Map(), NO_SETTINGS);
    expect(buckets).toEqual(STREAK_BUCKETS.map((bucket) => ({ bucket, count: 0 })));
  });

  it('counts members who never practised in the 0 band', () => {
    const users = [makeAuthUser({ id: 'a' }), makeAuthUser({ id: 'b' })];
    const { buckets, summary } = aggregateStreakStats(users, new Map(), NO_SETTINGS);
    expect(buckets.find((b) => b.bucket === '0')?.count).toBe(2);
    expect(summary.activeStreaks).toBe(0);
  });

  it('bands members by their current streak, not their longest', () => {
    const users = [makeAuthUser({ id: 'a' }), makeAuthUser({ id: 'b' })];
    const snapshots = new Map([
      ['a', snapshot({ current: 2, longest: 40 })],
      ['b', snapshot({ current: 0, longest: 9 })],
    ]);
    const { buckets, summary } = aggregateStreakStats(users, snapshots, NO_SETTINGS);
    expect(buckets.find((b) => b.bucket === '2')?.count).toBe(1);
    expect(buckets.find((b) => b.bucket === '0')?.count).toBe(1);
    expect(summary.activeStreaks).toBe(1);
  });

  it('ignores snapshots of members outside the population', () => {
    const snapshots = new Map([['outsider', snapshot({ current: 5 })]]);
    const { buckets } = aggregateStreakStats([makeAuthUser({ id: 'a' })], snapshots, NO_SETTINGS);
    expect(buckets.reduce((sum, b) => sum + b.count, 0)).toBe(1);
    expect(buckets.find((b) => b.bucket === '3-6')?.count).toBe(0);
  });

  it('counts a member as practised today only when their latest day is their own today', () => {
    const users = [makeAuthUser({ id: 'a' }), makeAuthUser({ id: 'b' })];
    const snapshots = new Map([
      ['a', snapshot({ current: 1, lastPracticeDate: '2026-12-06', today: '2026-12-06' })],
      ['b', snapshot({ current: 1, lastPracticeDate: '2026-12-05', today: '2026-12-06' })],
    ]);
    const { summary } = aggregateStreakStats(users, snapshots, NO_SETTINGS);
    expect(summary.practisedToday).toBe(1);
    expect(summary.activeStreaks).toBe(2);
  });

  it('passes the settings counts through', () => {
    const settings = { reminderEnabled: 3, reminderWithoutDevice: 1, displayDisabled: 2 };
    const { summary } = aggregateStreakStats([], new Map(), settings);
    expect(summary).toMatchObject(settings);
  });
});
