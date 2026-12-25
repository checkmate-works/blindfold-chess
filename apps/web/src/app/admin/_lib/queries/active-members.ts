import type { User } from '@supabase/supabase-js';
import { type SQL, and, desc, eq, gte, inArray, isNotNull, lte, min, sql, sum } from 'drizzle-orm';

import {
  chunkEditRequests,
  db,
  expEvents,
  gameComments,
  positionEditRequests,
  profiles,
  userActivityDays,
  userActivityLog,
} from '@/lib/db';
import type { DbTxOrDb } from '@/lib/db/types';

import {
  type ActiveEngagementOverview,
  type ActiveMemberEngagement,
  classifyLifecycle,
  frequencyDistribution,
  stickiness,
  summarizeEngagement,
  topEngaged,
} from '../active-engagement';
import {
  type ActivityDay,
  type MemberActivityDay,
  activeMemberSeries,
  locateActiveMembers,
  mergeActivityDays,
  placeActiveMembers,
} from '../active-members';
import { type ActiveMembersFilter, isInRegion } from '../active-region';
import { utcRangeBounds } from '../date-utils';
import type { MetricSeries, PeriodRange } from '../kpi-math';
import type { MemberLocations } from '../member-locations';
import { getAllAuthUsers } from './auth-users';
import { UGC_SOURCES, type UgcSource, liveInPeriodConditions } from './ugc-aggregation';

export type ActiveMembersOverview = {
  series: MetricSeries;
  locations: MemberLocations;
  /** The first practice day on record, or null when there is none. */
  recordsSince: string | null;
  engagement: ActiveEngagementOverview;
};

/** How many of the most active members the dashboard names. */
const TOP_MEMBERS = 10;

/**
 * Tables whose rows are something a member contributed: the UGC the other
 * KPIs count, and comments and edit proposals, which those leave out. Each
 * needs an index leading on its `created_at` (see `UgcSource`).
 */
const CONTRIBUTION_SOURCES: readonly Pick<
  UgcSource,
  'table' | 'createdAtColumn' | 'deletedAtColumn' | 'userIdColumn' | 'parentJoin'
>[] = [
  ...UGC_SOURCES,
  {
    table: gameComments,
    createdAtColumn: gameComments.createdAt,
    deletedAtColumn: gameComments.deletedAt,
    userIdColumn: gameComments.authorId,
  },
  {
    table: chunkEditRequests,
    createdAtColumn: chunkEditRequests.createdAt,
    deletedAtColumn: null,
    userIdColumn: chunkEditRequests.proposerId,
  },
  {
    table: positionEditRequests,
    createdAtColumn: positionEditRequests.createdAt,
    deletedAtColumn: null,
    userIdColumn: positionEditRequests.proposerId,
  },
];

/**
 * Entries of `user_activity_log` that make a member active. Read from the log
 * because the tables behind them keep only the current state: a like taken
 * back leaves no row, an edit no date of its own. Account actions (login,
 * password, profile), blocks and undoing a like or follow do not count.
 */
export const CONTRIBUTION_ACTIONS = [
  'like',
  'follow',
  'edit_post',
  'remove_post_attachment',
  'update_chunk',
  'update_position',
  'update_puzzle',
  'claim_game',
] as const;

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The days in `range` on which members contributed something, at most one
 * row per member, day and source.
 *
 * These rows record an instant and no time zone, so the day is read in the
 * zone of the member's latest practice day, or in UTC for a member who never
 * practised.
 */
async function getContributionDays(range: PeriodRange, executor: DbTxOrDb): Promise<ActivityDay[]> {
  // A local day starts up to 14 hours before the UTC day of the same date and
  // ends up to 12 hours after it, so read a day more on each side.
  const bounds = utcRangeBounds(range);
  const start = new Date(bounds.start.getTime() - DAY_MS);
  const end = new Date(bounds.end.getTime() + DAY_MS);

  const d = userActivityDays;
  const zones = executor
    .selectDistinctOn([d.userId], { userId: d.userId, timeZone: d.timeZone })
    .from(d)
    .orderBy(d.userId, desc(d.localDate))
    .as('latest_zones');
  const daysOf = (
    { table, createdAtColumn, userIdColumn, parentJoin }: (typeof CONTRIBUTION_SOURCES)[number],
    conditions: SQL[]
  ) => {
    const date = sql<string>`to_char(${createdAtColumn} AT TIME ZONE coalesce(${zones.timeZone}, 'UTC'), 'YYYY-MM-DD')`;
    const base = executor
      .selectDistinct({
        date: date.as('date'),
        userId: sql<string>`${userIdColumn}`.as('user_id'),
        timeZone: zones.timeZone,
      })
      .from(table);
    return (parentJoin ? base.innerJoin(parentJoin.table, parentJoin.on) : base)
      .leftJoin(zones, eq(zones.userId, userIdColumn))
      .where(and(isNotNull(userIdColumn), ...conditions));
  };

  const log = userActivityLog;
  const logSource = {
    table: log,
    createdAtColumn: log.createdAt,
    deletedAtColumn: null,
    userIdColumn: log.userId,
  };
  const rows = await Promise.all([
    ...CONTRIBUTION_SOURCES.map((source) =>
      daysOf(source, liveInPeriodConditions(source, start, end))
    ),
    daysOf(logSource, [
      ...liveInPeriodConditions(logSource, start, end),
      inArray(log.action, [...CONTRIBUTION_ACTIONS]),
    ]),
  ]);
  return rows.flat().filter(({ date }) => date >= range.startDate && date <= range.endDate);
}

/**
 * Every (member, day) in `range` on which a member was active, once each,
 * from the first practice day on record; see {@link getActiveMembers}.
 */
async function getActivityDays(
  range: PeriodRange,
  executor: DbTxOrDb
): Promise<{ rows: MemberActivityDay[]; recordsSince: string | null }> {
  const d = userActivityDays;
  const [practiceDays, contributionDays, [first]] = await Promise.all([
    executor
      .select({
        date: sql<string>`to_char(${d.localDate}, 'YYYY-MM-DD')`,
        userId: d.userId,
        timeZone: d.timeZone,
      })
      .from(d)
      .where(and(gte(d.localDate, range.startDate), lte(d.localDate, range.endDate))),
    getContributionDays(range, executor),
    executor.select({ date: min(d.localDate) }).from(d),
  ]);
  const recordsSince = first?.date ?? null;
  const rows = mergeActivityDays(practiceDays, contributionDays).filter(
    ({ date }) => recordsSince !== null && date >= recordsSince
  );
  return { rows, recordsSince };
}

/**
 * Net Exp each of `userIds` earned in `period`; a member without any has 0.
 *
 * It is the sum of `amount`, not a number of grants: when a challenge result
 * is removed, its grant stays and a second, negative row cancels it, so only
 * the sum comes out right.
 *
 * The days are UTC days, because these rows hold no time zone, while a
 * member's active days are days of their own calendar. The two can differ by
 * up to a day at the ends of the period, which is accepted for a figure that
 * only supports the active days. The table's index leads on `user_id`, so
 * always ask for named members, never for the period alone.
 */
async function getExpEarned(
  userIds: readonly string[],
  period: PeriodRange,
  executor: DbTxOrDb
): Promise<Map<string, number>> {
  const earned = new Map(userIds.map((userId) => [userId, 0]));
  if (userIds.length === 0) return earned;

  const { start, end } = utcRangeBounds(period);
  const e = expEvents;
  const rows = await executor
    .select({ userId: e.userId, amount: sum(e.amount).mapWith(Number) })
    .from(e)
    .where(and(inArray(e.userId, [...userIds]), gte(e.createdAt, start), lte(e.createdAt, end)))
    .groupBy(e.userId);
  for (const { userId, amount } of rows) earned.set(userId, amount);
  return earned;
}

/** The most active members of `period`, with their Exp and username. */
async function getTopMembers(
  rows: readonly MemberActivityDay[],
  period: PeriodRange,
  executor: DbTxOrDb
): Promise<ActiveEngagementOverview['topMembers']> {
  const top = topEngaged(summarizeEngagement(rows, period).values(), TOP_MEMBERS);
  if (top.length === 0) return [];

  const userIds = top.map((m) => m.userId);
  const [expEarned, named] = await Promise.all([
    getExpEarned(userIds, period, executor),
    executor
      .select({ id: profiles.id, username: profiles.username })
      .from(profiles)
      .where(inArray(profiles.id, userIds)),
  ]);
  const usernames = new Map(named.map((p) => [p.id, p.username]));
  return top.map((m) => ({
    ...m,
    expEarned: expEarned.get(m.userId) ?? 0,
    username: usernames.get(m.userId) ?? null,
  }));
}

/**
 * Daily active members in `period`, compared with `previous` (which must end
 * before `period` starts), where they are and how engaged.
 *
 * Active means having done one of these while signed in, on the web or in
 * the app:
 * - finished a practice that earned Exp (the rows of `user_activity_days`)
 * - created content ({@link getContributionDays})
 * - liked, followed or edited something ({@link CONTRIBUTION_ACTIONS})
 *
 * Visitors who only read, and players without an account, are not counted.
 *
 * A day is the member's own calendar day, not a UTC day like the other KPIs,
 * because that is what `user_activity_days` records. A member east of UTC can
 * already be on the day after `period` ends; that day is counted once the
 * period includes it.
 *
 * @design Joined when read, not written to `user_activity_days`
 *
 * The streak is counted from that table, so a row for a like would extend a
 * streak without any practice. Joining here also covers the contributions
 * made before they were counted. They are still counted only from the first
 * practice day on: earlier days would show contributors alone, and the start
 * of practice records would read as growth.
 */
export async function getActiveMembers(
  period: PeriodRange,
  previous: PeriodRange,
  executor: DbTxOrDb = db,
  listAuthUsers: () => Promise<Pick<User, 'id' | 'created_at'>[]> = getAllAuthUsers
): Promise<ActiveMembersOverview> {
  const [{ rows, recordsSince }, authUsers] = await Promise.all([
    getActivityDays({ startDate: previous.startDate, endDate: period.endDate }, executor),
    listAuthUsers(),
  ]);
  const series = activeMemberSeries(rows, period, previous, recordsSince);
  const isComparable = recordsSince !== null && previous.startDate >= recordsSince;
  const { start, end } = utcRangeBounds(period);
  const signedUpInPeriod = new Set(
    authUsers
      .filter(({ created_at }) => {
        const signedUpAt = new Date(created_at);
        return signedUpAt >= start && signedUpAt <= end;
      })
      .map(({ id }) => id)
  );
  return {
    series,
    locations: locateActiveMembers(rows, period),
    recordsSince,
    engagement: {
      stickiness: stickiness(series),
      frequency: frequencyDistribution(rows, period, previous, isComparable),
      lifecycle: isComparable ? classifyLifecycle(rows, period, previous, signedUpInPeriod) : null,
      topMembers: await getTopMembers(rows, period, executor),
    },
  };
}

/**
 * The members {@link getActiveMembers} counts in `region` for `period`, so
 * that the list a count links to holds the members it counted.
 */
export async function getActiveMemberIds(
  { period, region }: ActiveMembersFilter,
  executor: DbTxOrDb = db
): Promise<Set<string>> {
  const { rows } = await getActivityDays(period, executor);
  return new Set(
    [...placeActiveMembers(rows, period)]
      .filter(([, country]) => isInRegion(country, region))
      .map(([userId]) => userId)
  );
}

/**
 * How engaged each member {@link getActiveMembers} counts in `region` was in
 * `period`. The keys are the members {@link getActiveMemberIds} returns.
 */
export async function getActiveMemberEngagement(
  { period, region }: ActiveMembersFilter,
  executor: DbTxOrDb = db
): Promise<Map<string, ActiveMemberEngagement>> {
  const { rows } = await getActivityDays(period, executor);
  const countries = placeActiveMembers(rows, period);
  const members = [...summarizeEngagement(rows, period).values()].filter(({ userId }) =>
    isInRegion(countries.get(userId) ?? null, region)
  );
  const expEarned = await getExpEarned(
    members.map((m) => m.userId),
    period,
    executor
  );
  return new Map(members.map((m) => [m.userId, { ...m, expEarned: expEarned.get(m.userId) ?? 0 }]));
}
