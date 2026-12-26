import {
  DESKTOP_WEEKS,
  getHeatmapDateRangeForWeeks,
  utcDateKey,
} from '@blindfold-chess/features/exp';
import { and, eq, gte, lte, sum } from 'drizzle-orm';

import { db, expEvents } from '@/lib/db';
import { utcDateSql } from '@/lib/db/utc-date-sql';

export type ExpHeatmapData = {
  /** Daily totals keyed by 'YYYY-MM-DD'. */
  daily: Record<string, number>;
  /** Daily totals broken down by module (menuType), keyed by 'YYYY-MM-DD'. */
  dailyByModule: Record<string, Record<string, number>>;
  /**
   * ISO timestamp of the instant the date range was derived from. The client
   * lays out the grid and the recent-days chart from this rather than its own
   * clock: a client whose `new Date()` falls on a different UTC day (slow
   * hydration, or a payload replayed from the router cache) would otherwise
   * draw a range the data does not cover.
   */
  asOf: string;
};

/**
 * Fetches daily Exp totals and per-module breakdowns for the heatmap.
 *
 * Uses the existing `idx_exp_events_user_created(userId, createdAt)` index
 * for efficient range scanning.
 */
export async function getExpHeatmapData(
  userId: string,
  now: Date = new Date()
): Promise<ExpHeatmapData> {
  const { startDate, endDate } = getHeatmapDateRangeForWeeks(now, DESKTOP_WEEKS);

  // endDate is UTC midnight; extend to the end of the UTC day for the query
  const endOfDay = new Date(endDate);
  endOfDay.setUTCHours(23, 59, 59, 999);

  const whereClause = and(
    eq(expEvents.userId, userId),
    gte(expEvents.createdAt, startDate),
    lte(expEvents.createdAt, endOfDay)
  );

  const dateExpr = utcDateSql(expEvents.createdAt);

  // Fetch daily totals and per-module breakdowns in parallel
  const [dailyRows, moduleRows] = await Promise.all([
    db
      .select({
        date: dateExpr.as('date'),
        total: sum(expEvents.amount).as('total'),
      })
      .from(expEvents)
      .where(whereClause)
      .groupBy(dateExpr),
    db
      .select({
        date: dateExpr.as('date'),
        menuType: expEvents.menuType,
        total: sum(expEvents.amount).as('total'),
      })
      .from(expEvents)
      .where(whereClause)
      .groupBy(dateExpr, expEvents.menuType),
  ]);

  // The heatmap cell's color comes from `daily` and its tooltip breakdown
  // from `dailyByModule`, so both must bucket on the same key — the
  // derivation is named once rather than copy-pasted into each pass, where a
  // timezone fix applied to one would desync the cell from its tooltip.
  const bucketKey = (date: unknown): string =>
    typeof date === 'string' ? date : utcDateKey(new Date(date as string | number | Date));

  const daily: Record<string, number> = Object.fromEntries(
    dailyRows.map((row) => [bucketKey(row.date), Number(row.total) || 0])
  );

  const dailyByModule: Record<string, Record<string, number>> = {};
  for (const row of moduleRows) {
    const dateStr = bucketKey(row.date);
    const moduleKey = row.menuType ?? 'unknown';
    dailyByModule[dateStr] = {
      ...dailyByModule[dateStr],
      [moduleKey]: Number(row.total) || 0,
    };
  }

  return { daily, dailyByModule, asOf: now.toISOString() };
}
