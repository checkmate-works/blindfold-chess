import { describe, expect, it } from 'vitest';

import {
  type ActiveMemberEngagement,
  classifyLifecycle,
  compareEngagement,
  frequencyBucketOf,
  frequencyDistribution,
  stickiness,
  summarizeEngagement,
  topEngaged,
} from './active-engagement';
import { type MemberActivityDay, activeMemberSeries, mergeActivityDays } from './active-members';

const period = { startDate: '2026-12-11', endDate: '2026-12-20' };
const previous = { startDate: '2026-12-01', endDate: '2026-12-10' };

const practice = (userId: string, date: string): MemberActivityDay => ({
  userId,
  date,
  timeZone: 'Asia/Tokyo',
  practised: true,
  contributed: false,
});
/** `count` practice days in a row from the `first` of December. */
const practices = (userId: string, first: number, count: number) =>
  Array.from({ length: count }, (_, i) =>
    practice(userId, `2026-12-${String(first + i).padStart(2, '0')}`)
  );
const member = (
  userId: string,
  values: Partial<ActiveMemberEngagement> = {}
): ActiveMemberEngagement => ({
  userId,
  activeDays: 1,
  practiceDays: 0,
  contributionDays: 0,
  expEarned: 0,
  lastActiveDate: '2026-12-11',
  ...values,
});
const ids = (members: { userId: string }[]) => members.map((m) => m.userId);

describe('summarizeEngagement', () => {
  it('counts a day with a practice and contributions as one active day and one of each kind', () => {
    const day = { userId: 'a', date: '2026-12-11', timeZone: 'Asia/Tokyo' };
    const engagement = summarizeEngagement(mergeActivityDays([day], [day, day]), period);
    expect(engagement.get('a')).toEqual({
      userId: 'a',
      activeDays: 1,
      practiceDays: 1,
      contributionDays: 1,
      lastActiveDate: '2026-12-11',
    });
  });

  it('counts the days of the period only, bounds included, whatever their order', () => {
    const rows = ['2026-12-20', '2026-12-21', '2026-12-11', '2026-12-10'].map((date) =>
      practice('a', date)
    );
    const engagement = summarizeEngagement([...rows, practice('b', '2026-12-10')], period);
    expect([...engagement.keys()]).toEqual(['a']);
    expect(engagement.get('a')).toMatchObject({ activeDays: 2, lastActiveDate: '2026-12-20' });
  });
});

describe('frequencyBucketOf', () => {
  it.each([
    [1, 'd1'],
    [2, 'd2_3'],
    [3, 'd2_3'],
    [4, 'd4_7'],
    [7, 'd4_7'],
    [8, 'd8plus'],
  ])('puts %i active days in %s', (activeDays, bucket) => {
    expect(frequencyBucketOf(activeDays)).toBe(bucket);
  });
});

describe('frequencyDistribution', () => {
  const rows = [
    ...practices('a', 11, 1),
    ...practices('b', 11, 8),
    ...practices('c', 9, 4),
    ...practices('d', 1, 4),
  ];

  it('has every group in order, adding up to the active members of the period', () => {
    const distribution = frequencyDistribution(rows, period, previous, true);
    expect(distribution).toEqual([
      { bucket: 'd1', total: 1, previousTotal: 0 },
      { bucket: 'd2_3', total: 1, previousTotal: 1 },
      { bucket: 'd4_7', total: 0, previousTotal: 1 },
      { bucket: 'd8plus', total: 1, previousTotal: 0 },
    ]);
    const { total } = activeMemberSeries(rows, period, previous, previous.startDate);
    expect(distribution.reduce((sum, d) => sum + d.total, 0)).toBe(total);
  });

  it('has no previous figures when the previous period is not fully on record', () => {
    const distribution = frequencyDistribution(rows, period, previous, false);
    expect(distribution.map((d) => d.previousTotal)).toEqual([0, 0, 0, 0]);
    expect(distribution.map((d) => d.total)).toEqual([1, 1, 0, 1]);
  });
});

describe('classifyLifecycle', () => {
  const rows = [
    practice('signedUp', '2026-12-12'),
    practice('stayed', '2026-12-02'),
    practice('stayed', '2026-12-12'),
    practice('cameBack', '2026-12-12'),
    practice('left', '2026-12-02'),
  ];

  it('makes new, retained and returned add up to the active members of the period', () => {
    const counts = classifyLifecycle(rows, period, previous, new Set(['signedUp']));
    expect(counts).toEqual({ new: 1, retained: 1, returned: 1, churned: 1 });
    const { total } = activeMemberSeries(rows, period, previous, previous.startDate);
    expect(counts.new + counts.retained + counts.returned).toBe(total);
  });

  it('counts a member who signed up in the period as new even with a day in the previous one', () => {
    const counts = classifyLifecycle(rows, period, previous, new Set(['stayed']));
    expect(counts).toMatchObject({ new: 1, retained: 0 });
  });

  it('counts a first activity of a member who signed up earlier as returned', () => {
    const counts = classifyLifecycle([practice('a', '2026-12-12')], period, previous, new Set());
    expect(counts).toEqual({ new: 0, retained: 0, returned: 1, churned: 0 });
  });

  it('leaves out a member who signed up in the period without being active', () => {
    const counts = classifyLifecycle([], period, previous, new Set(['a']));
    expect(counts).toEqual({ new: 0, retained: 0, returned: 0, churned: 0 });
  });
});

describe('stickiness', () => {
  it('is 1 when every active member came every day', () => {
    const { avgPerDay, total } = activeMemberSeries(
      [...practices('a', 11, 10), ...practices('b', 11, 10)],
      period,
      previous,
      previous.startDate
    );
    expect(stickiness({ avgPerDay, total })).toBe(1);
  });

  it('is the share of the members active on an average day', () => {
    expect(stickiness({ avgPerDay: 2, total: 8 })).toBe(0.25);
  });

  it('is null when nobody was active', () => {
    expect(stickiness({ avgPerDay: 0, total: 0 })).toBeNull();
  });
});

describe('topEngaged', () => {
  it('ranks by active days, then the latest active day, then the id, up to the limit', () => {
    const members = [
      member('d'),
      member('c', { activeDays: 2 }),
      member('b', { activeDays: 2 }),
      member('a', { activeDays: 2, lastActiveDate: '2026-12-10' }),
      member('e', { activeDays: 3 }),
    ];
    expect(ids(topEngaged(members, 4))).toEqual(['e', 'b', 'c', 'a']);
  });
});

describe('compareEngagement', () => {
  const low = member('low');
  const high = member('high', {
    activeDays: 2,
    practiceDays: 2,
    contributionDays: 2,
    expEarned: 2,
    lastActiveDate: '2026-12-12',
  });

  it.each(['activeDays', 'practiceDays', 'contributionDays', 'expEarned', 'lastActive'] as const)(
    'sorts by %s in both directions',
    (key) => {
      expect(ids([high, low].sort(compareEngagement(key, 'asc')))).toEqual(['low', 'high']);
      expect(ids([low, high].sort(compareEngagement(key, 'desc')))).toEqual(['high', 'low']);
    }
  );

  it('breaks ties the same way in both directions', () => {
    const tied = [
      member('b'),
      member('a'),
      member('later', { lastActiveDate: '2026-12-12' }),
      member('more', { activeDays: 2 }),
    ];
    const expected = ['more', 'later', 'a', 'b'];
    expect(ids([...tied].sort(compareEngagement('expEarned', 'asc')))).toEqual(expected);
    expect(ids([...tied].sort(compareEngagement('expEarned', 'desc')))).toEqual(expected);
  });
});
