import { utcDateKey } from '@blindfold-chess/features/exp';
import { and, count, gte, isNotNull, lte, sql } from 'drizzle-orm';

import {
  CHALLENGE_ATTEMPT_PLATFORMS,
  type ChallengeAttemptPlatform,
} from '@/lib/challenge/attempt-platform';
import { CONSENT_DECISIONS, type ConsentDecision } from '@/lib/consent/consent-cookie';
import { CONSENT_REGIMES, type ConsentRegime } from '@/lib/consent/consent-regime';
import { consentAnswerCounts, consentBannerViews, db, likes, profiles } from '@/lib/db';
import { utcDateSql } from '@/lib/db/utc-date-sql';

import { SIGNUP_METHOD_ORDER, type SignupMethod } from '../../users/_lib/signup-method';
import {
  SIGNUP_PLATFORM_BUCKETS,
  type SignupPlatformBucket,
} from '../../users/_lib/signup-platform-label';
import { SIGNUP_PROGRESS_ORDER, type SignupProgress } from '../../users/_lib/signup-progress';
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
  type ChallengePlatformCounts,
  getChallengeAttemptDays,
  sumByPlatform,
} from './challenge-attempts';
import { type Signup, describeSignups } from './signups';
import {
  UGC_SOURCES,
  type UgcSource,
  getUgcSourceCountsByDate,
  liveInPeriodConditions,
} from './ugc-aggregation';

export type DashboardMetricKey =
  'newUsers' | 'ugcPosts' | 'likes' | 'challenges' | 'newSupporters' | 'consentAnswers';

/**
 * Who gave a like. A member's like stays a member's after their account is
 * purged, although the row then names nobody.
 */
export type LikerKind = 'member' | 'visitor';

export const LIKER_KINDS: readonly LikerKind[] = ['visitor', 'member'];

/**
 * Whether a signed-out visitor gave a like. `visitor_hash` is what tells
 * theirs apart, not a missing `user_id`: a purged member's likes have neither.
 */
export const fromVisitorExpr = sql<boolean>`${isNotNull(likes.visitorHash)}`;

export function likerKindOf(fromVisitor: boolean): LikerKind {
  return fromVisitor ? 'visitor' : 'member';
}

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
  /** The period's challenge attempts, with how many reached an end. */
  challengePlatforms: ChallengePlatformCounts[];
  /** What each metric's figure is made of. */
  breakdowns: {
    /**
     * New users by how far they got through registration as of now, not as of
     * the period's end: someone who finishes later moves to `completed`.
     */
    signupProgress: BucketTotals<SignupProgress>[];
    /**
     * New users by where they registered. Only those who completed it; see
     * {@link Signup}'s `platform`.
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
    /** Challenge attempts by the platform they were started on. */
    challengePlatform: BucketTotals<ChallengeAttemptPlatform>[];
    /**
     * Answers to the cookie banner by which button was pressed, where the
     * banner asks before analytics load. The consent rate is a share of these.
     */
    consentDecision: BucketTotals<ConsentDecision>[];
    /**
     * Presses on the banner where it is a notice and analytics load without
     * an answer: `granted` acknowledged it, `denied` turned analytics off.
     */
    consentNoticeDecision: BucketTotals<ConsentDecision>[];
    /**
     * Page loads that showed the banner to a visitor who had not answered, by
     * what the banner was: the question (`opt_in`) or the notice (`opt_out`).
     */
    consentViews: BucketTotals<ConsentRegime>[];
  };
};

type LikeDay = { targetType: string; fromVisitor: boolean; date: string; count: number };

/**
 * Likes per UTC day, kind of target and kind of liker. `likes` has no soft
 * delete: a removed like is a deleted row.
 */
async function getLikeDays(start: Date, end: Date): Promise<LikeDay[]> {
  const dateExpr = utcDateSql(likes.createdAt);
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
  const dateExpr = utcDateSql(createdAtColumn);
  const base = db.selectDistinct({ date: dateExpr.as('date'), userId: userIdColumn }).from(table);
  const rows = await (parentJoin ? base.innerJoin(parentJoin.table, parentJoin.on) : base).where(
    and(...liveInPeriodConditions(source, start, end))
  );
  return rows.flatMap((r) =>
    r.userId == null ? [] : [{ date: r.date, userId: r.userId as string }]
  );
}

/**
 * Members who supported the site for the first time, per UTC day.
 *
 * Read from `profiles.supporter_since`, which keeps the date of the first
 * support, monthly or one-time. `subscriptions` could not answer this: it has
 * no one-time support, and someone who cancels and comes back has two rows.
 */
async function getNewSupportersByDate(start: Date, end: Date): Promise<Map<string, number>> {
  const dateExpr = utcDateSql(profiles.supporterSince);
  const rows = await db
    .select({ date: dateExpr.as('date'), count: count() })
    .from(profiles)
    .where(and(gte(profiles.supporterSince, start), lte(profiles.supporterSince, end)))
    .groupBy(dateExpr);
  return new Map(rows.map((r) => [r.date, r.count]));
}

/**
 * Answers to the cookie banner per UTC day, which is how they are stored,
 * apart for each regime: a press under one is not the same act as under the
 * other.
 */
async function getConsentAnswerDays(
  range: PeriodRange
): Promise<Record<ConsentRegime, BucketDay<ConsentDecision>[]>> {
  const rows = await db
    .select()
    .from(consentAnswerCounts)
    .where(
      and(
        gte(consentAnswerCounts.day, range.startDate),
        lte(consentAnswerCounts.day, range.endDate)
      )
    );
  const ofRegime = (regime: ConsentRegime) =>
    rows
      .filter((r) => r.regime === regime)
      .map((r) => ({ bucket: r.decision as ConsentDecision, date: r.day, count: r.answers }));
  return { opt_in: ofRegime('opt_in'), opt_out: ofRegime('opt_out') };
}

/** Views of the cookie banner per UTC day and regime. */
async function getConsentViewDays(range: PeriodRange): Promise<BucketDay<ConsentRegime>[]> {
  const rows = await db
    .select()
    .from(consentBannerViews)
    .where(
      and(gte(consentBannerViews.day, range.startDate), lte(consentBannerViews.day, range.endDate))
    );
  return rows.map((r) => ({ bucket: r.regime as ConsentRegime, date: r.day, count: r.views }));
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
 * `period` starts. The Supabase Auth user list is walked once for both as
 * well.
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
    newSupporters,
    consentAnswerDays,
    consentViewDays,
    challengeDays,
  ] = await Promise.all([
    getAllAuthUsers(),
    Promise.all(UGC_SOURCES.map((source) => getUgcSourceCountsByDate(source, start, end))),
    getLikeDays(start, end),
    Promise.all(UGC_SOURCES.map((source) => getSourcePosterDays(source, start, end))),
    getNewSupportersByDate(start, end),
    getConsentAnswerDays({ startDate: previous.startDate, endDate: period.endDate }),
    getConsentViewDays({ startDate: previous.startDate, endDate: period.endDate }),
    getChallengeAttemptDays(start, end),
  ]);

  const newUsers = aggregateByDay(allUsers, (u) => u.created_at, period);
  const previousNewUsers = aggregateByDay(allUsers, (u) => u.created_at, previous);

  // The accounts of both periods: the signup breakdowns bucket the same people
  // the New Users card counts.
  const signupDate = (user: Signup['user']) => utcDateKey(new Date(user.created_at));
  const signups = await describeSignups(
    allUsers.filter((user) => {
      const date = signupDate(user);
      return date >= previous.startDate && date <= period.endDate;
    })
  );
  const signupDays = <K extends string>(bucketOf: (signup: Signup) => K | null): BucketDay<K>[] =>
    signups.flatMap((signup) => {
      const bucket = bucketOf(signup);
      return bucket === null ? [] : [{ bucket, date: signupDate(signup.user), count: 1 }];
    });

  const likeTargetDays = likeDays.map(({ targetType, date, count: n }) => ({
    bucket: targetType,
    date,
    count: n,
  }));
  const likerDays = likeDays.map(({ fromVisitor, date, count: n }): BucketDay<LikerKind> => ({
    bucket: likerKindOf(fromVisitor),
    date,
    count: n,
  }));
  const challengeStarts = challengeDays.map(
    ({ platform, date, started }): BucketDay<ChallengeAttemptPlatform> => ({
      bucket: platform,
      date,
      count: started,
    })
  );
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
      challenges: seriesFromCounts(countsByDate(challengeStarts), period, previous),
      newSupporters: seriesFromCounts(newSupporters, period, previous),
      consentAnswers: seriesFromCounts(countsByDate(consentAnswerDays.opt_in), period, previous),
    },
    activePosters: {
      total: activePosters.total,
      previousTotal: activePosters.previousTotal,
    },
    challengePlatforms: sumByPlatform(
      challengeDays.filter(({ date }) => date >= period.startDate && date <= period.endDate)
    ),
    breakdowns: {
      signupProgress: bucketTotals(
        signupDays((s) => s.progress),
        period,
        previous,
        SIGNUP_PROGRESS_ORDER
      ),
      signupPlatform: bucketTotals(
        signupDays((s) => s.platform),
        period,
        previous,
        SIGNUP_PLATFORM_BUCKETS
      ),
      signupMethod: bucketTotals(
        signupDays((s) => s.method),
        period,
        previous,
        SIGNUP_METHOD_ORDER
      ),
      ugcSource: totalsBySource((i) => seriesFromCounts(postCountsBySource[i], period, previous)),
      likeTarget: bucketTotals(likeTargetDays, period, previous),
      consentDecision: bucketTotals(consentAnswerDays.opt_in, period, previous, CONSENT_DECISIONS),
      consentNoticeDecision: bucketTotals(
        consentAnswerDays.opt_out,
        period,
        previous,
        CONSENT_DECISIONS
      ),
      consentViews: bucketTotals(consentViewDays, period, previous, CONSENT_REGIMES),
      challengePlatform: bucketTotals(
        challengeStarts,
        period,
        previous,
        CHALLENGE_ATTEMPT_PLATFORMS
      ),
      liker: bucketTotals(likerDays, period, previous, LIKER_KINDS),
      posterSource: totalsBySource((i) => posterSeries(posterDaysBySource[i], period, previous)),
    },
  };
}
