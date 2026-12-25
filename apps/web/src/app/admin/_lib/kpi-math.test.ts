import { describe, expect, it } from 'vitest';

import {
  bucketShare,
  bucketTotals,
  formatPercentChange,
  formatShare,
  percentChange,
  posterSeries,
  seriesFromCounts,
} from './kpi-math';

const period = { startDate: '2026-03-04', endDate: '2026-03-06' };
const previous = { startDate: '2026-03-01', endDate: '2026-03-03' };

describe('percentChange', () => {
  it('is the relative change from the previous value', () => {
    expect(percentChange(150, 100)).toBe(50);
    expect(percentChange(75, 100)).toBe(-25);
    expect(percentChange(100, 100)).toBe(0);
  });

  it('has no value when the previous period was empty', () => {
    expect(percentChange(5, 0)).toBeNull();
    expect(percentChange(0, 0)).toBeNull();
  });

  it('is -100 when the current period is empty', () => {
    expect(percentChange(0, 8)).toBe(-100);
  });
});

describe('formatShare', () => {
  it('writes the part as a percentage of the whole', () => {
    expect(formatShare(3, 13)).toBe('23.1%');
    expect(formatShare(0, 4)).toBe('0.0%');
  });

  it('has no value when the whole is empty', () => {
    expect(formatShare(0, 0)).toBeNull();
  });
});

describe('formatPercentChange', () => {
  it('always writes the sign of a non-zero change', () => {
    expect(formatPercentChange(12.34)).toBe('+12.3%');
    expect(formatPercentChange(-4.56)).toBe('−4.6%');
  });

  it('writes no sign for a change that rounds to zero', () => {
    expect(formatPercentChange(0)).toBe('0.0%');
    expect(formatPercentChange(-0.04)).toBe('0.0%');
  });

  it('groups thousands', () => {
    expect(formatPercentChange(1234.5)).toBe('+1,234.5%');
  });
});

describe('seriesFromCounts', () => {
  const counts = new Map([
    ['2026-03-01', 2],
    ['2026-03-03', 1],
    ['2026-03-04', 4],
    ['2026-03-06', 5],
    // Outside both periods: ignored.
    ['2026-02-28', 100],
  ]);

  it('cuts one map into the two periods, filling the days without a key', () => {
    const series = seriesFromCounts(counts, period, previous);

    expect(series.daily).toEqual([
      { date: '2026-03-04', count: 4 },
      { date: '2026-03-05', count: 0 },
      { date: '2026-03-06', count: 5 },
    ]);
    expect(series.previousDaily).toEqual([
      { date: '2026-03-01', count: 2 },
      { date: '2026-03-02', count: 0 },
      { date: '2026-03-03', count: 1 },
    ]);
  });

  it('totals each period and averages the selected one per day', () => {
    const series = seriesFromCounts(counts, period, previous);

    expect(series.total).toBe(9);
    expect(series.previousTotal).toBe(3);
    expect(series.avgPerDay).toBe(3);
  });

  it('is all zeros for an empty map', () => {
    const series = seriesFromCounts(new Map(), period, previous);

    expect(series.total).toBe(0);
    expect(series.previousTotal).toBe(0);
    expect(series.avgPerDay).toBe(0);
    expect(series.daily).toHaveLength(3);
  });
});

describe('posterSeries', () => {
  it('counts a member who posted on several days once in the period total', () => {
    const series = posterSeries(
      [
        { date: '2026-03-04', userId: 'a' },
        { date: '2026-03-05', userId: 'a' },
        { date: '2026-03-06', userId: 'a' },
        { date: '2026-03-06', userId: 'b' },
      ],
      period,
      previous
    );

    expect(series.total).toBe(2);
    expect(series.daily.map((d) => d.count)).toEqual([1, 1, 2]);
  });

  it('counts a member once per day when several sources report them', () => {
    const series = posterSeries(
      [
        { date: '2026-03-04', userId: 'a' },
        { date: '2026-03-04', userId: 'a' },
      ],
      period,
      previous
    );

    expect(series.total).toBe(1);
    expect(series.daily[0].count).toBe(1);
  });

  it('keeps the two periods apart', () => {
    const series = posterSeries(
      [
        { date: '2026-03-02', userId: 'a' },
        { date: '2026-03-02', userId: 'b' },
        { date: '2026-03-03', userId: 'c' },
        { date: '2026-03-05', userId: 'a' },
      ],
      period,
      previous
    );

    expect(series.previousTotal).toBe(3);
    expect(series.previousDaily.map((d) => d.count)).toEqual([0, 2, 1]);
    expect(series.total).toBe(1);
  });

  it('averages the daily values, not the period total', () => {
    const series = posterSeries(
      [
        { date: '2026-03-04', userId: 'a' },
        { date: '2026-03-05', userId: 'a' },
        { date: '2026-03-06', userId: 'a' },
      ],
      period,
      previous
    );

    expect(series.total).toBe(1);
    expect(series.avgPerDay).toBe(1);
  });
});

describe('bucketTotals', () => {
  it('sums each bucket over both periods and ignores other days', () => {
    const totals = bucketTotals(
      [
        { bucket: 'web', date: '2026-02-28', count: 9 },
        { bucket: 'web', date: '2026-03-01', count: 1 },
        { bucket: 'web', date: '2026-03-04', count: 2 },
        { bucket: 'web', date: '2026-03-06', count: 3 },
        { bucket: 'ios', date: '2026-03-03', count: 4 },
        { bucket: 'ios', date: '2026-03-07', count: 9 },
      ],
      period,
      previous
    );

    expect(totals).toEqual([
      { bucket: 'web', total: 5, previousTotal: 1 },
      { bucket: 'ios', total: 0, previousTotal: 4 },
    ]);
  });

  it('reports a listed bucket that is empty, and no other', () => {
    const rows = [{ bucket: 'ios', date: '2026-02-01', count: 1 }];

    expect(bucketTotals(rows, period, previous, ['web'])).toEqual([
      { bucket: 'web', total: 0, previousTotal: 0 },
    ]);
  });
});

describe('bucketShare', () => {
  it("takes one bucket's share of all of them in each period", () => {
    const totals = [
      { bucket: 'visitor', total: 1, previousTotal: 3 },
      { bucket: 'member', total: 3, previousTotal: 1 },
    ];

    expect(bucketShare(totals, 'visitor')).toEqual({ share: 0.25, previousShare: 0.75 });
  });

  it('has no share for a period without anything to share', () => {
    const totals = [
      { bucket: 'visitor', total: 0, previousTotal: 0 },
      { bucket: 'member', total: 2, previousTotal: 0 },
    ];

    expect(bucketShare(totals, 'visitor')).toEqual({ share: 0, previousShare: null });
  });
});
