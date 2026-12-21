import { and, count, eq, gte, lte, sql } from 'drizzle-orm';

import { db, likes, subscriptions } from '@/lib/db';
import { listAllAuthUsers } from '@/lib/supabase/list-all-auth-users';

import {
  type MetricSeries,
  type PeriodRange,
  type PosterDay,
  posterSeries,
  seriesFromCounts,
} from '../kpi-math';
import { aggregateByDay } from './aggregate-by-day';
import {
  UGC_SOURCES,
  type UgcSource,
  getUgcSourceCountsByDate,
  liveConditions,
  liveInPeriodConditions,
} from './ugc-aggregation';

export type DashboardMetricKey = 'newUsers' | 'ugcPosts' | 'likes' | 'activePosters';

export type UgcSourceTotals = {
  source: UgcSource['name'];
  total: number;
  previousTotal: number;
};

/**
 * Everything the dashboard's cards, chart and side panels show for one
 * selected period, with the same figures for the period before it.
 */
export type DashboardOverview = {
  period: PeriodRange;
  previous: PeriodRange;
  metrics: Record<DashboardMetricKey, MetricSeries>;
  ugcBySource: UgcSourceTotals[];
  allTime: {
    users: number;
    ugcPosts: number;
    activeSupporters: number;
  };
};

/** Likes per UTC day. `likes` has no soft delete: a removed like is a deleted row. */
async function getLikeCountsByDate(start: Date, end: Date): Promise<Map<string, number>> {
  const dateExpr = sql<string>`DATE(${likes.createdAt} AT TIME ZONE 'UTC')`;
  const rows = await db
    .select({ date: dateExpr.as('date'), count: count() })
    .from(likes)
    .where(and(gte(likes.createdAt, start), lte(likes.createdAt, end)))
    .groupBy(dateExpr);
  return new Map(rows.map((r) => [r.date, r.count]));
}

/**
 * The (day, member) pairs of one source: who posted on which UTC day. NULL
 * authors (account-less `games`) are dropped, so they do not become one
 * phantom poster shared by every anonymous submission.
 */
async function getSourcePosterDays(
  source: UgcSource,
  start: Date,
  end: Date
): Promise<PosterDay[]> {
  const { table, createdAtColumn, userIdColumn, parentJoin } = source;
  const dateExpr = sql<string>`DATE(${createdAtColumn} AT TIME ZONE 'UTC')`;
  const base = db.selectDistinct({ date: dateExpr.as('date'), userId: userIdColumn }).from(table);
  const rows = await (parentJoin ? base.innerJoin(parentJoin.table, parentJoin.on) : base).where(
    and(...liveInPeriodConditions(source, start, end))
  );
  return rows.flatMap((r) =>
    r.userId == null ? [] : [{ date: r.date, userId: r.userId as string }]
  );
}

/** Every live row of a source, whenever it was created. */
async function countLiveRows(source: UgcSource): Promise<number> {
  const { table, parentJoin } = source;
  const base = db.select({ total: count() }).from(table);
  const [row] = await (parentJoin ? base.innerJoin(parentJoin.table, parentJoin.on) : base).where(
    and(...liveConditions(source))
  );
  return row?.total ?? 0;
}

/** Subscriptions Stripe reports as `active`: paying now, not trialing or past due. */
async function countActiveSupporters(): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(subscriptions)
    .where(eq(subscriptions.status, 'active'));
  return row?.total ?? 0;
}

function sumMaps(maps: readonly Map<string, number>[]): Map<string, number> {
  const combined = new Map<string, number>();
  for (const map of maps) {
    for (const [date, value] of map) {
      combined.set(date, (combined.get(date) ?? 0) + value);
    }
  }
  return combined;
}

/**
 * Aggregate the dashboard for `period` and for `previous`, the period it is
 * compared with.
 *
 * Each table is read once over the range that spans both periods and the
 * result cut in two afterwards, so the comparison costs wider range scans
 * rather than a second round of queries; `previous` must therefore end before
 * `period` starts. The Supabase Auth user list is walked once as well: the
 * same list gives both periods' sign-ups and the all-time user count.
 */
export async function getDashboardOverview(
  period: PeriodRange,
  previous: PeriodRange
): Promise<DashboardOverview> {
  const start = new Date(`${previous.startDate}T00:00:00Z`);
  const end = new Date(`${period.endDate}T23:59:59.999Z`);

  const [
    allUsers,
    postCountsBySource,
    likeCounts,
    posterDaysBySource,
    liveRowsBySource,
    supporters,
  ] = await Promise.all([
    listAllAuthUsers(),
    Promise.all(UGC_SOURCES.map((source) => getUgcSourceCountsByDate(source, start, end))),
    getLikeCountsByDate(start, end),
    Promise.all(UGC_SOURCES.map((source) => getSourcePosterDays(source, start, end))),
    Promise.all(UGC_SOURCES.map((source) => countLiveRows(source))),
    countActiveSupporters(),
  ]);

  const newUsers = aggregateByDay(allUsers, (u) => u.created_at, period);
  const previousNewUsers = aggregateByDay(allUsers, (u) => u.created_at, previous);

  const ugcBySource = UGC_SOURCES.map((source, i) => {
    const series = seriesFromCounts(postCountsBySource[i], period, previous);
    return { source: source.name, total: series.total, previousTotal: series.previousTotal };
  });

  return {
    period,
    previous,
    metrics: {
      newUsers: {
        total: newUsers.total,
        previousTotal: previousNewUsers.total,
        avgPerDay: newUsers.daily.length === 0 ? 0 : newUsers.total / newUsers.daily.length,
        daily: newUsers.daily,
        previousDaily: previousNewUsers.daily,
      },
      ugcPosts: seriesFromCounts(sumMaps(postCountsBySource), period, previous),
      likes: seriesFromCounts(likeCounts, period, previous),
      activePosters: posterSeries(posterDaysBySource.flat(), period, previous),
    },
    ugcBySource,
    allTime: {
      users: allUsers.length,
      ugcPosts: liveRowsBySource.reduce((total, n) => total + n, 0),
      activeSupporters: supporters,
    },
  };
}
