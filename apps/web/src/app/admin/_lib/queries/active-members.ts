import { and, gte, lte, min, sql } from 'drizzle-orm';

import { db, userActivityDays } from '@/lib/db';
import type { DbTxOrDb } from '@/lib/db/types';

import {
  type ActiveMemberLocations,
  activeMemberSeries,
  locateActiveMembers,
} from '../active-members';
import type { MetricSeries, PeriodRange } from '../kpi-math';

export type ActiveMembersOverview = {
  series: MetricSeries;
  locations: ActiveMemberLocations;
  /** The first practice day on record, or null when there is none. */
  recordsSince: string | null;
};

/**
 * Daily active members in `period`, compared with `previous` (which must end
 * before `period` starts), and where they are.
 *
 * Active means having finished a practice that earned Exp while signed in, on
 * the web or in the app: the rows of `user_activity_days`. Visitors who only
 * read, and players without an account, are not counted.
 *
 * A day is the member's own calendar day, not a UTC day like the other KPIs,
 * because that is what the table records. A member east of UTC can already be
 * on the day after `period` ends; that day is counted once the period
 * includes it.
 */
export async function getActiveMembers(
  period: PeriodRange,
  previous: PeriodRange,
  executor: DbTxOrDb = db
): Promise<ActiveMembersOverview> {
  const d = userActivityDays;
  const [rows, [first]] = await Promise.all([
    executor
      .select({
        date: sql<string>`to_char(${d.localDate}, 'YYYY-MM-DD')`,
        userId: d.userId,
        timeZone: d.timeZone,
      })
      .from(d)
      .where(and(gte(d.localDate, previous.startDate), lte(d.localDate, period.endDate))),
    executor.select({ date: min(d.localDate) }).from(d),
  ]);
  const recordsSince = first?.date ?? null;

  return {
    series: activeMemberSeries(rows, period, previous, recordsSince),
    locations: locateActiveMembers(rows, period),
    recordsSince,
  };
}
