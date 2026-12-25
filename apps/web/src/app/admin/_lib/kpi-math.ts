/**
 * Arithmetic behind the dashboard's KPI cards, free of database imports so
 * the client components that draw the cards can use it too.
 */
import { type DailyCount, fillDateRange } from './queries/aggregate-by-day';

export type PeriodRange = { startDate: string; endDate: string };

/** A figure for the selected period and for the period before it. */
export type PeriodTotals = { total: number; previousTotal: number };

/** One metric over the selected period and over the period before it. */
export type MetricSeries = PeriodTotals & {
  /** Mean of the selected period's daily values. */
  avgPerDay: number;
  daily: DailyCount[];
  previousDaily: DailyCount[];
};

/**
 * Change from `previous` to `current` in percent, or `null` when `previous`
 * is zero: growth from nothing has no percentage, and showing "+∞%" or
 * "+100%" for it would overstate a single sign-up after a quiet month.
 */
export function percentChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

/**
 * `+12.3%` / `−4.5%` / `0.0%`. The sign is always written, so the direction
 * does not depend on the badge's colour.
 */
export function formatPercentChange(change: number, locale = 'en'): string {
  const rounded = Math.round(change * 10) / 10;
  const magnitude = new Intl.NumberFormat(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(Math.abs(rounded));
  if (rounded === 0) return `${magnitude}%`;
  return `${rounded > 0 ? '+' : '−'}${magnitude}%`;
}

/**
 * Difference between two ratios in percentage points, or `null` when either
 * is missing. A rate that goes from 40% to 50% is up 10 points; calling it
 * "+25%", as {@link percentChange} would, reads as a different claim.
 */
export function pointChange(current: number | null, previous: number | null): number | null {
  return current === null || previous === null ? null : (current - previous) * 100;
}

/** `+2.3 pt` / `−4.0 pt` / `0.0 pt`, signed like {@link formatPercentChange}. */
export function formatPointChange(change: number, locale = 'en'): string {
  return formatPercentChange(change, locale).replace(/%$/, ' pt');
}

/** `23.1%`: `part` of `whole`, or `null` when there is nothing to take a share of. */
export function formatShare(part: number, whole: number, locale = 'en'): string | null {
  return whole === 0 ? null : formatRatio(part / whole, locale);
}

/** A ratio between 0 and 1 as `23.1%`. */
export function formatRatio(ratio: number, locale = 'en'): string {
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(ratio);
}

function mean(daily: readonly DailyCount[]): number {
  if (daily.length === 0) return 0;
  return daily.reduce((sum, d) => sum + d.count, 0) / daily.length;
}

function sum(daily: readonly DailyCount[]): number {
  return daily.reduce((total, d) => total + d.count, 0);
}

/**
 * Cut one per-day count map that spans both periods into a {@link MetricSeries}.
 * Fetching the two periods as one range halves the queries; days without a
 * key count as zero.
 */
export function seriesFromCounts(
  countsByDate: Map<string, number>,
  period: PeriodRange,
  previous: PeriodRange
): MetricSeries {
  const daily = fillDateRange(period.startDate, period.endDate, countsByDate);
  const previousDaily = fillDateRange(previous.startDate, previous.endDate, countsByDate);
  return {
    total: sum(daily),
    previousTotal: sum(previousDaily),
    avgPerDay: mean(daily),
    daily,
    previousDaily,
  };
}

/** `count` occurrences of one bucket on one UTC day (`YYYY-MM-DD`). */
export type BucketDay<K extends string> = { bucket: K; date: string; count: number };

/**
 * Per-bucket totals of both periods, for a metric's breakdown. `buckets`
 * lists the ones to report even when nothing fell into them; other buckets
 * follow when they have a row in either period.
 */
export function bucketTotals<K extends string>(
  rows: readonly BucketDay<K>[],
  period: PeriodRange,
  previous: PeriodRange,
  buckets: readonly K[] = []
): (PeriodTotals & { bucket: K })[] {
  const totals = new Map<K, PeriodTotals>(
    buckets.map((bucket) => [bucket, { total: 0, previousTotal: 0 }])
  );
  // `YYYY-MM-DD` keys order the same as the dates they name.
  const within = (date: string, range: PeriodRange) =>
    date >= range.startDate && date <= range.endDate;

  for (const { bucket, date, count } of rows) {
    const inPeriod = within(date, period);
    if (!inPeriod && !within(date, previous)) continue;
    const entry = totals.get(bucket) ?? { total: 0, previousTotal: 0 };
    totals.set(
      bucket,
      inPeriod
        ? { ...entry, total: entry.total + count }
        : { ...entry, previousTotal: entry.previousTotal + count }
    );
  }
  return [...totals].map(([bucket, entry]) => ({ bucket, ...entry }));
}

/** `count` occurrences of one bucket, whenever they were. */
export type BucketCount<K extends string = string> = { bucket: K; count: number };

/**
 * Per-bucket totals without a period. `buckets` works as in
 * {@link bucketTotals}: listed ones are reported even at zero.
 */
export function countByBucket<K extends string>(
  rows: readonly BucketCount<K>[],
  buckets: readonly K[] = []
): BucketCount<K>[] {
  const counts = new Map<K, number>(buckets.map((bucket) => [bucket, 0]));
  for (const { bucket, count } of rows) counts.set(bucket, (counts.get(bucket) ?? 0) + count);
  return [...counts].map(([bucket, count]) => ({ bucket, count }));
}

/**
 * One bucket's share of all of them, between 0 and 1, in both periods; `null`
 * for a period in which nothing fell into any bucket.
 */
export type PeriodShare = { share: number | null; previousShare: number | null };

export function bucketShare<K extends string>(
  totals: readonly (PeriodTotals & { bucket: K })[],
  bucket: K
): PeriodShare {
  const shareIn = (key: keyof PeriodTotals) => {
    const whole = totals.reduce((acc, entry) => acc + entry[key], 0);
    if (whole === 0) return null;
    return (totals.find((entry) => entry.bucket === bucket)?.[key] ?? 0) / whole;
  };
  return { share: shareIn('total'), previousShare: shareIn('previousTotal') };
}

/** A member who posted on a day; one row per (day, member), in any order. */
export type PosterDay = { date: string; userId: string };

/**
 * Active posters as a {@link MetricSeries}. Unlike a count, the period total
 * is not the sum of the days: a member who posts on ten days is one active
 * poster, so the total is the distinct members across the period and each
 * day's value the distinct members of that day. `avgPerDay` is the mean of
 * the daily values.
 */
export function posterSeries(
  rows: readonly PosterDay[],
  period: PeriodRange,
  previous: PeriodRange
): MetricSeries {
  const usersByDate = new Map<string, Set<string>>();
  for (const { date, userId } of rows) {
    const users = usersByDate.get(date) ?? new Set<string>();
    users.add(userId);
    usersByDate.set(date, users);
  }
  const countsByDate = new Map([...usersByDate].map(([date, users]) => [date, users.size]));

  // `YYYY-MM-DD` keys order the same as the dates they name.
  const distinctIn = ({ startDate, endDate }: PeriodRange) =>
    new Set(rows.filter((r) => r.date >= startDate && r.date <= endDate).map((r) => r.userId)).size;

  const daily = fillDateRange(period.startDate, period.endDate, countsByDate);
  const previousDaily = fillDateRange(previous.startDate, previous.endDate, countsByDate);
  return {
    total: distinctIn(period),
    previousTotal: distinctIn(previous),
    avgPerDay: mean(daily),
    daily,
    previousDaily,
  };
}
