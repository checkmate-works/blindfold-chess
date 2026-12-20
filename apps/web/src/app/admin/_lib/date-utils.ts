/**
 * `YYYY-MM-DD` helpers for the admin date-range picker.
 *
 * Both take the reference instant as a defaulted parameter: the callers (the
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

const DAY_MS = 24 * 60 * 60 * 1000;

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
