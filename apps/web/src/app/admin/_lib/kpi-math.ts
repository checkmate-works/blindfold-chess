/**
 * Arithmetic behind the dashboard's KPI cards, free of database imports so
 * the client components that draw the cards can use it too.
 */
import { type DailyCount, fillDateRange } from './queries/aggregate-by-day';

export type PeriodRange = { startDate: string; endDate: string };

/** One metric over the selected period and over the period before it. */
export type MetricSeries = {
  total: number;
  previousTotal: number;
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
