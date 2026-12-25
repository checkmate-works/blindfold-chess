import { describe, expect, it } from 'vitest';

import {
  type ActivityDay,
  activeMemberSeries,
  locateActiveMembers,
  mergeActivityDays,
} from './active-members';

const period = { startDate: '2026-12-08', endDate: '2026-12-10' };
const previous = { startDate: '2026-12-05', endDate: '2026-12-07' };
const day = (
  date: string,
  userId: string,
  timeZone: string | null = 'Asia/Tokyo'
): ActivityDay => ({
  date,
  userId,
  timeZone,
});

describe('activeMemberSeries', () => {
  const rows = [day('2026-12-06', 'a'), day('2026-12-08', 'a'), day('2026-12-09', 'a')];

  it('counts a member once in the total and once on each day', () => {
    const series = activeMemberSeries(
      [...rows, day('2026-12-09', 'b')],
      period,
      previous,
      '2026-12-05'
    );
    expect(series.total).toBe(2);
    expect(series.daily.map((d) => d.count)).toEqual([1, 2, 0]);
    expect(series.avgPerDay).toBe(1);
    expect(series.previousTotal).toBe(1);
  });

  it('does not compare with a period that was only partly recorded', () => {
    const series = activeMemberSeries(rows, period, previous, '2026-12-06');
    expect(series.previousTotal).toBe(0);
    expect(series.previousDaily).toEqual([]);
  });

  it('leaves days before the first record out of the chart and the average', () => {
    const series = activeMemberSeries(rows, period, previous, '2026-12-09');
    expect(series.daily.map((d) => d.date)).toEqual(['2026-12-09', '2026-12-10']);
    expect(series.avgPerDay).toBe(0.5);
  });
});

describe('mergeActivityDays', () => {
  it('keeps one row per member and day, with the time zone of the practice day', () => {
    const practised = day('2026-12-08', 'a', 'Europe/Paris');
    const contributed = [
      day('2026-12-08', 'a', 'Asia/Tokyo'),
      day('2026-12-09', 'a', 'Asia/Tokyo'),
      day('2026-12-09', 'a', 'Asia/Tokyo'),
      day('2026-12-08', 'b', null),
    ];
    expect(mergeActivityDays([practised], contributed)).toEqual([
      { ...practised, practised: true, contributed: true },
      { ...day('2026-12-09', 'a', 'Asia/Tokyo'), practised: false, contributed: true },
      { ...day('2026-12-08', 'b', null), practised: false, contributed: true },
    ]);
  });

  it('remembers both the practice and the contribution of one day', () => {
    const [both] = mergeActivityDays([day('2026-12-08', 'a')], [day('2026-12-08', 'a')]);
    expect(both).toMatchObject({ practised: true, contributed: true });
  });

  it('does not flag a day of practice alone as a contribution', () => {
    const [practiceOnly] = mergeActivityDays([day('2026-12-08', 'a')], []);
    expect(practiceOnly).toMatchObject({ practised: true, contributed: false });
  });
});

describe('locateActiveMembers', () => {
  it('counts a member with no known time zone as without a country', () => {
    const located = locateActiveMembers([day('2026-12-08', 'a', null)], period);
    expect(located.withoutCountry).toBe(1);
    expect(located.countries).toEqual([]);
  });

  it('counts each member once, in the country of most of their days', () => {
    const { countries } = locateActiveMembers(
      [
        day('2026-12-08', 'a', 'Asia/Tokyo'),
        day('2026-12-09', 'a', 'Asia/Tokyo'),
        day('2026-12-10', 'a', 'America/New_York'),
        day('2026-12-08', 'b', 'Africa/Nairobi'),
      ],
      period
    );
    expect(countries).toEqual([
      { country: 'JP', count: 1 },
      { country: 'KE', count: 1 },
    ]);
  });

  it('takes the more recent country on a tie', () => {
    const { countries } = locateActiveMembers(
      [day('2026-12-08', 'a', 'Asia/Tokyo'), day('2026-12-09', 'a', 'Pacific/Apia')],
      period
    );
    expect(countries).toEqual([{ country: 'WS', count: 1 }]);
  });

  it('lists every continent, most members first', () => {
    const { continents } = locateActiveMembers(
      [
        day('2026-12-08', 'a', 'Pacific/Tongatapu'),
        day('2026-12-08', 'b', 'Pacific/Fiji'),
        day('2026-12-08', 'c', 'Africa/Lagos'),
      ],
      period
    );
    expect(continents).toHaveLength(7);
    expect(continents.slice(0, 3)).toEqual([
      { continent: 'oceania', count: 2 },
      { continent: 'africa', count: 1 },
      { continent: 'asia', count: 0 },
    ]);
  });

  it('keeps members whose zone has no country apart, and ignores other periods', () => {
    const located = locateActiveMembers(
      [day('2026-12-08', 'a', 'Etc/UTC'), day('2026-12-07', 'b', 'Asia/Tokyo')],
      period
    );
    expect(located.withoutCountry).toBe(1);
    expect(located.countries).toEqual([]);
  });
});
