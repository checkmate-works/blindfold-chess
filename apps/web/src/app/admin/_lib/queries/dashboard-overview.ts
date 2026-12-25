import { utcDateKey } from '@blindfold-chess/features/exp';
import { and, count, eq, gte, inArray, isNotNull, lte, sql } from 'drizzle-orm';

import type { ConsentDecision } from '@/lib/consent/consent-cookie';
import { consentAnswerCounts, db, likes, profiles, subscriptions } from '@/lib/db';

import { fetchSignupPlatformByUser } from '../../users/_lib/queries/population';
import { getSignupMethod } from '../../users/_lib/queries/signup-methods';
import { SIGNUP_METHOD_ORDER, type SignupMethod } from '../../users/_lib/signup-method';
import {
  SIGNUP_PLATFORM_BUCKETS,
  type SignupPlatformBucket,
  signupPlatformBucketOf,
} from '../../users/_lib/signup-platform-label';
import {
  SIGNUP_PROGRESS_ORDER,
  type SignupProgress,
  signupProgressOf,
} from '../../users/_lib/signup-progress';
import { utcRangeBounds } from '../date-utils';
import {
  type BucketDay,
  type MetricSeries,
  type PeriodRange,
  type PeriodTotals,
  type PosterDay,
  bucketTotals,
  posterSeries,
  seriesFromCounts,
} from '../kpi-math';
import { aggregateByDay } from './aggregate-by-day';
import { getAllAuthUsers } from './auth-users';
import {
  UGC_SOURCES,
  type UgcSource,
  getUgcSourceCountsByDate,
  liveConditions,
  liveInPeriodConditions,
} from './ugc-aggregation';

export type DashboardMetricKey =
  'newUsers' | 'ugcPosts' | 'likes' | 'newSupporters' | 'consentAnswers';

/**
 * Who gave a like. A member's like stays a member's after their account is
 * purged, although the row then names nobody.
 */
export type LikerKind = 'member' | 'visitor';

const LIKER_KINDS: readonly LikerKind[] = ['visitor', 'member'];

const CONSENT_DECISIONS: readonly ConsentDecision[] = ['granted', 'denied'];

/** One bucket of a breakdown with its figure for both periods. */
export type BucketTotals<K extends string = string> = PeriodTotals & { bucket: K };

/**
 * Everything the dashboard's cards, chart and side panels show for one
 * selected period, with the same figures for the period before it.
 */
export type DashboardOverview = {
  period: PeriodRange;
  previous: PeriodRange;
  metrics: Record<DashboardMetricKey, MetricSeries>;
  /** The distinct members behind the UGC posts. */
  activePosters: PeriodTotals;
  /** What each metric's figure is made of. */
  breakdowns: {
    /**
     * New users by how far they got through registration as of now, not as of
     * the period's end: someone who finishes later moves to `completed`.
     */
    signupProgress: BucketTotals<SignupProgress>[];
    /**
     * New users by where they registered. Only those who completed it: the
     * platform is recorded at that step, so the others would all land in
     * "not recorded" beside members from before it was recorded.
     */
    signupPlatform: BucketTotals<SignupPlatformBucket>[];
    /** New users by how they sign in. */
    signupMethod: BucketTotals<SignupMethod>[];
    ugcSource: BucketTotals<UgcSource['name']>[];
    /**
     * Likes by what was liked, as `likes.target_type` spells it. Only the
     * kinds liked in either period.
     */
    likeTarget: BucketTotals[];
    /** Likes by whether a member or a signed-out visitor gave them. */
    liker: BucketTotals<LikerKind>[];
    /**
     * Distinct posters of each UGC source. They add up to more than the
     * active posters: a member who posted to two sources is in both.
     */
    posterSource: BucketTotals<UgcSource['name']>[];
    /** Answers to the cookie banner by which button was pressed. */
    consentDecision: BucketTotals<ConsentDecision>[];
  };
  /** Where the service stands now, whatever the period. */
  summary: {
    users: number;
    ugcPosts: number;
    activeSupporters: number;
  };
};

type LikeDay = { targetType: string; fromVisitor: boolean; date: string; count: number };

/**
 * Likes per UTC day, kind of target and kind of liker. `likes` has no soft
 * delete: a removed like is a deleted row.
 *
 * `visitor_hash` is what tells a visitor's like apart, not a missing
 * `user_id`: a purged member's likes have neither.
 */
async function getLikeDays(start: Date, end: Date): Promise<LikeDay[]> {
  const dateExpr = sql<string>`DATE(${likes.createdAt} AT TIME ZONE 'UTC')`;
  const fromVisitorExpr = sql<boolean>`${isNotNull(likes.visitorHash)}`;
  return db
    .select({
      targetType: likes.targetType,
      fromVisitor: fromVisitorExpr.as('from_visitor'),
      date: dateExpr.as('date'),
      count: count(),
    })
    .from(likes)
    .where(and(gte(likes.createdAt, start), lte(likes.createdAt, end)))
    .groupBy(likes.targetType, fromVisitorExpr, dateExpr);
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

/** Which of the given auth users have a profile, i.e. completed registration. */
async function getIdsWithProfile(userIds: readonly string[]): Promise<Set<string>> {
  if (userIds.length === 0) return new Set();
  const rows = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(inArray(profiles.id, [...userIds]));
  return new Set(rows.map((r) => r.id));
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

/**
 * Members who supported the site for the first time, per UTC day.
 *
 * Read from `profiles.supporter_since`, which keeps the date of the first
 * support, monthly or one-time. `subscriptions` could not answer this: it has
 * no one-time support, and someone who cancels and comes back has two rows.
 */
async function getNewSupportersByDate(start: Date, end: Date): Promise<Map<string, number>> {
  const dateExpr = sql<string>`DATE(${profiles.supporterSince} AT TIME ZONE 'UTC')`;
  const rows = await db
    .select({ date: dateExpr.as('date'), count: count() })
    .from(profiles)
    .where(and(gte(profiles.supporterSince, start), lte(profiles.supporterSince, end)))
    .groupBy(dateExpr);
  return new Map(rows.map((r) => [r.date, r.count]));
}

/** Answers to the cookie banner per UTC day, which is how they are stored. */
async function getConsentAnswerDays(range: PeriodRange): Promise<BucketDay<ConsentDecision>[]> {
  const rows = await db
    .select()
    .from(consentAnswerCounts)
    .where(
      and(
        gte(consentAnswerCounts.day, range.startDate),
        lte(consentAnswerCounts.day, range.endDate)
      )
    );
  return rows.map((r) => ({
    bucket: r.decision as ConsentDecision,
    date: r.day,
    count: r.answers,
  }));
}

/** Total the per-day counts of several buckets into one count per day. */
function countsByDate(rows: readonly BucketDay<string>[]): Map<string, number> {
  return sumMaps(rows.map((r) => new Map([[r.date, r.count]])));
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
 * same list gives both periods' sign-ups and the summary's user count.
 */
export async function getDashboardOverview(
  period: PeriodRange,
  previous: PeriodRange
): Promise<DashboardOverview> {
  const { start, end } = utcRangeBounds({
    startDate: previous.startDate,
    endDate: period.endDate,
  });

  const [
    allUsers,
    postCountsBySource,
    likeDays,
    posterDaysBySource,
    liveRowsBySource,
    supporters,
    newSupporters,
    consentAnswerDays,
  ] = await Promise.all([
    getAllAuthUsers(),
    Promise.all(UGC_SOURCES.map((source) => getUgcSourceCountsByDate(source, start, end))),
    getLikeDays(start, end),
    Promise.all(UGC_SOURCES.map((source) => getSourcePosterDays(source, start, end))),
    Promise.all(UGC_SOURCES.map((source) => countLiveRows(source))),
    countActiveSupporters(),
    getNewSupportersByDate(start, end),
    getConsentAnswerDays({ startDate: previous.startDate, endDate: period.endDate }),
  ]);

  const newUsers = aggregateByDay(allUsers, (u) => u.created_at, period);
  const previousNewUsers = aggregateByDay(allUsers, (u) => u.created_at, previous);

  // One entry per user who registered in either period: the signup
  // breakdowns bucket the same people the New Users card counts.
  const signups = allUsers
    .map((user) => ({ user, date: utcDateKey(new Date(user.created_at)) }))
    .filter(({ date }) => date >= previous.startDate && date <= period.endDate);
  const signupIds = signups.map(({ user }) => user.id);
  const [platformByUser, idsWithProfile] = await Promise.all([
    fetchSignupPlatformByUser(signupIds),
    getIdsWithProfile(signupIds),
  ]);

  const likeTargetDays = likeDays.map(({ targetType, date, count: n }) => ({
    bucket: targetType,
    date,
    count: n,
  }));
  const likerDays = likeDays.map(({ fromVisitor, date, count: n }): BucketDay<LikerKind> => ({
    bucket: fromVisitor ? 'visitor' : 'member',
    date,
    count: n,
  }));
  const activePosters = posterSeries(posterDaysBySource.flat(), period, previous);

  const totalsBySource = (seriesOf: (sourceIndex: number) => MetricSeries) =>
    UGC_SOURCES.map((source, i) => {
      const { total, previousTotal } = seriesOf(i);
      return { bucket: source.name, total, previousTotal };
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
      likes: seriesFromCounts(countsByDate(likeTargetDays), period, previous),
      newSupporters: seriesFromCounts(newSupporters, period, previous),
      consentAnswers: seriesFromCounts(countsByDate(consentAnswerDays), period, previous),
    },
    activePosters: {
      total: activePosters.total,
      previousTotal: activePosters.previousTotal,
    },
    breakdowns: {
      signupProgress: bucketTotals(
        signups.map(({ user, date }) => ({
          bucket: signupProgressOf(user, idsWithProfile.has(user.id)),
          date,
          count: 1,
        })),
        period,
        previous,
        SIGNUP_PROGRESS_ORDER
      ),
      signupPlatform: bucketTotals(
        signups
          .filter(({ user }) => idsWithProfile.has(user.id))
          .map(({ user, date }) => ({
            bucket: signupPlatformBucketOf(platformByUser.get(user.id)),
            date,
            count: 1,
          })),
        period,
        previous,
        SIGNUP_PLATFORM_BUCKETS
      ),
      signupMethod: bucketTotals(
        signups.map(({ user, date }) => ({ bucket: getSignupMethod(user), date, count: 1 })),
        period,
        previous,
        SIGNUP_METHOD_ORDER
      ),
      ugcSource: totalsBySource((i) => seriesFromCounts(postCountsBySource[i], period, previous)),
      likeTarget: bucketTotals(likeTargetDays, period, previous),
      consentDecision: bucketTotals(consentAnswerDays, period, previous, CONSENT_DECISIONS),
      liker: bucketTotals(likerDays, period, previous, LIKER_KINDS),
      posterSource: totalsBySource((i) => posterSeries(posterDaysBySource[i], period, previous)),
    },
    summary: {
      users: allUsers.length,
      ugcPosts: liveRowsBySource.reduce((total, n) => total + n, 0),
      activeSupporters: supporters,
    },
  };
}
