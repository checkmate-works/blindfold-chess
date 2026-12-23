import { type SQL, and, desc, eq, gte, inArray, isNotNull, lte, min, sql } from 'drizzle-orm';

import {
  chunkEditRequests,
  db,
  gameComments,
  positionEditRequests,
  userActivityDays,
  userActivityLog,
} from '@/lib/db';
import type { DbTxOrDb } from '@/lib/db/types';

import {
  type ActiveMemberLocations,
  type ActivityDay,
  activeMemberSeries,
  locateActiveMembers,
  mergeActivityDays,
  placeActiveMembers,
} from '../active-members';
import { type ActiveMembersFilter, isInRegion } from '../active-region';
import { utcRangeBounds } from '../date-utils';
import type { MetricSeries, PeriodRange } from '../kpi-math';
import { UGC_SOURCES, type UgcSource, liveInPeriodConditions } from './ugc-aggregation';

export type ActiveMembersOverview = {
  series: MetricSeries;
  locations: ActiveMemberLocations;
  /** The first practice day on record, or null when there is none. */
  recordsSince: string | null;
};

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
): Promise<{ rows: ActivityDay[]; recordsSince: string | null }> {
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
 * Daily active members in `period`, compared with `previous` (which must end
 * before `period` starts), and where they are.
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
  executor: DbTxOrDb = db
): Promise<ActiveMembersOverview> {
  const { rows, recordsSince } = await getActivityDays(
    { startDate: previous.startDate, endDate: period.endDate },
    executor
  );
  return {
    series: activeMemberSeries(rows, period, previous, recordsSince),
    locations: locateActiveMembers(rows, period),
    recordsSince,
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
