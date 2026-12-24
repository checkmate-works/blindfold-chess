/**
 * `YYYY-MM-DD` helpers for the admin date-range picker.
 *
 * They take the reference instant as a defaulted parameter: the callers (the
 * admin page and the picker) read the clock, and leap days, year boundaries
 * and DST edges become checkable without `vi.setSystemTime` — which every
 * case in this module's suite previously needed.
 */
import { utcDateKey } from '@blindfold-chess/features/exp';

/** The UTC date `days - 1` days before `now`, inclusive of today. */
export function daysAgo(days: number, now: Date = new Date()): string {
  const start = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - days + 1)
  );
  return utcDateKey(start);
}

export function today(now: Date = new Date()): string {
  return utcDateKey(now);
}

/** The last UTC day that is over. */
export function yesterday(now: Date = new Date()): string {
  return daysAgo(2, now);
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The instants a `YYYY-MM-DD` range covers when its days are UTC days: from
 * the first millisecond of `startDate` to the last millisecond of `endDate`,
 * both inclusive. Every admin query that filters a timestamp column by the
 * selected period reads its bounds here, so they all count the same rows for
 * the same period.
 */
export function utcRangeBounds(range: { startDate: string; endDate: string }): {
  start: Date;
  end: Date;
} {
  return {
    start: new Date(`${range.startDate}T00:00:00Z`),
    end: new Date(`${range.endDate}T23:59:59.999Z`),
  };
}

/**
 * The range of the same length that ends the day before `startDate`: what the
 * dashboard compares the selected period with. A 28-day period is compared
 * with the 28 days before it, so both cover the same weekdays.
 *
 * A range that cannot be read (a hand-edited URL) or that runs backwards has
 * nothing before it to compare with; it is returned unchanged, and both
 * periods then aggregate to the same empty result.
 */
export function previousPeriod(
  startDate: string,
  endDate: string
): { startDate: string; endDate: string } {
  const start = new Date(`${startDate}T00:00:00Z`).getTime();
  const end = new Date(`${endDate}T00:00:00Z`).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end < start) {
    return { startDate, endDate };
  }
  const days = Math.round((end - start) / DAY_MS) + 1;
  return {
    startDate: utcDateKey(new Date(start - days * DAY_MS)),
    endDate: utcDateKey(new Date(start - DAY_MS)),
  };
}

/**
 * `value` when it is a real `YYYY-MM-DD` date, otherwise `fallback`. The
 * period comes from the URL, and an unreadable date (a hand-edited or
 * truncated link) would reach the queries as an Invalid Date and fail the
 * whole page with a 500; falling back shows the default period instead.
 */
export function dateKeyOr(value: string, fallback: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const parsed = new Date(`${value}T00:00:00Z`);
  // `2026-02-31` parses (as March 3rd); only a date that round-trips is real.
  return !Number.isNaN(parsed.getTime()) && utcDateKey(parsed) === value ? value : fallback;
}
