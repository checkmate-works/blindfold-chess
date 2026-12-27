import { and, count, eq, isNotNull, min, sql, sum } from 'drizzle-orm';

import { CONSENT_DECISIONS, type ConsentDecision } from '@/lib/consent/consent-cookie';
import type { ConsentRegime } from '@/lib/consent/consent-regime';
import {
  consentAnswerCounts,
  consentBannerViews,
  db,
  likes,
  profiles,
  subscriptions,
} from '@/lib/db';

import { SIGNUP_METHOD_ORDER, type SignupMethod } from '../../users/_lib/signup-method';
import {
  SIGNUP_PLATFORM_BUCKETS,
  type SignupPlatformBucket,
} from '../../users/_lib/signup-platform-label';
import { SIGNUP_PROGRESS_ORDER, type SignupProgress } from '../../users/_lib/signup-progress';
import { ALL_REGIONS } from '../active-region';
import { type BucketCount, type PeriodRange, countByBucket } from '../kpi-math';
import { getActiveMemberIds } from './active-members';
import { getAllAuthUsers } from './auth-users';
import { type ChallengePlatformCounts, getChallengePlatformTotals } from './challenge-attempts';
import { LIKER_KINDS, type LikerKind, fromVisitorExpr, likerKindOf } from './dashboard-overview';
import { describeSignups } from './signups';
import { UGC_SOURCES, type UgcSource, liveConditions } from './ugc-aggregation';

/**
 * Where the service stands now, by the same categories the dashboard's period
 * view has: everything counted since the service began, whatever period is
 * selected there.
 */
export type DashboardSummary = {
  activeMembers: {
    /**
     * Members active in the days before now that the caller asked for. An
     * all-time count would be nearly every member, so this is the one figure
     * here that looks back over a range.
     */
    recentlyActive: number;
    ugcPosts: {
      total: number;
      /** Distinct members behind the posts. */
      posters: number;
      bySource: BucketCount<UgcSource['name']>[];
    };
    likes: {
      total: number;
      byLiker: BucketCount<LikerKind>[];
      /** Only the kinds that have been liked, as `likes.target_type` spells them. */
      byTarget: BucketCount[];
    };
    /** Challenge attempts per platform. */
    challenges: ChallengePlatformCounts[];
  };
  users: {
    total: number;
    byProgress: BucketCount<SignupProgress>[];
    /** Only accounts that completed registration; see `Signup.platform`. */
    byPlatform: BucketCount<SignupPlatformBucket>[];
    byMethod: BucketCount<SignupMethod>[];
  };
  supporters: {
    /** Monthly supporters paying now. */
    active: number;
    /** Members who have ever supported the site, monthly or once. */
    ever: number;
  };
  consent: {
    /** Answers where the banner asks before analytics load. */
    byDecision: BucketCount<ConsentDecision>[];
    /** The first day an answer was counted, or null when none has been. */
    since: string | null;
    /**
     * What became of the banners shown, for each regime. Counted from
     * `viewsSince`, which is later than `since`: the answers here are only
     * those given from that day on, so that they are a share of the views.
     */
    reach: Record<ConsentRegime, ConsentReach>;
    /** The first day a view was counted, or null when none has been. */
    viewsSince: string | null;
  };
};

/** Banner views under one regime and the answers given since views are counted. */
export type ConsentReach = { views: number; granted: number; denied: number };

/** Every live row of a source, whenever it was created. */
async function countLiveRows(source: UgcSource): Promise<number> {
  const { table, parentJoin } = source;
  const base = db.select({ total: count() }).from(table);
  const [row] = await (parentJoin ? base.innerJoin(parentJoin.table, parentJoin.on) : base).where(
    and(...liveConditions(source))
  );
  return row?.total ?? 0;
}

/** Everyone with a live row in a source. Account-less `games` have no author. */
async function getPosterIds(source: UgcSource): Promise<string[]> {
  const { table, userIdColumn, parentJoin } = source;
  const base = db.selectDistinct({ userId: sql<string>`${userIdColumn}` }).from(table);
  const rows = await (parentJoin ? base.innerJoin(parentJoin.table, parentJoin.on) : base).where(
    and(isNotNull(userIdColumn), ...liveConditions(source))
  );
  return rows.map((r) => r.userId);
}

async function getLikeCounts(): Promise<
  { targetType: string; fromVisitor: boolean; count: number }[]
> {
  return db
    .select({
      targetType: likes.targetType,
      fromVisitor: fromVisitorExpr.as('from_visitor'),
      count: count(),
    })
    .from(likes)
    .groupBy(likes.targetType, fromVisitorExpr);
}

/** Subscriptions Stripe reports as `active`: paying now, not trialing or past due. */
async function countActiveSupporters(): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(subscriptions)
    .where(eq(subscriptions.status, 'active'));
  return row?.total ?? 0;
}

async function countEverSupporters(): Promise<number> {
  const [row] = await db
    .select({ total: count() })
    .from(profiles)
    .where(isNotNull(profiles.supporterSince));
  return row?.total ?? 0;
}

type ConsentAnswerTotal = {
  regime: string;
  decision: string;
  answers: number;
  /** Those of `answers` given since the first banner view was counted. */
  answersSinceViews: number;
  since: string | null;
};

async function getConsentAnswerTotals(): Promise<ConsentAnswerTotal[]> {
  const c = consentAnswerCounts;
  const firstViewDay = db.select({ day: min(consentBannerViews.day) }).from(consentBannerViews);
  return db
    .select({
      regime: c.regime,
      decision: c.decision,
      answers: sum(c.answers).mapWith(Number),
      answersSinceViews:
        sql<number>`coalesce(sum(${c.answers}) filter (where ${c.day} >= (${firstViewDay})), 0)`.mapWith(
          Number
        ),
      since: min(c.day),
    })
    .from(c)
    .groupBy(c.regime, c.decision);
}

async function getConsentViewTotals(): Promise<
  { regime: string; views: number; since: string | null }[]
> {
  const v = consentBannerViews;
  return db
    .select({ regime: v.regime, views: sum(v.views).mapWith(Number), since: min(v.day) })
    .from(v)
    .groupBy(v.regime);
}

const earliest = (days: readonly (string | null)[]) =>
  days.reduce<string | null>(
    (first, day) => (day !== null && (first === null || day < first) ? day : first),
    null
  );

/** `recent` is the range {@link DashboardSummary} counts active members over. */
export async function getDashboardSummary(recent: PeriodRange): Promise<DashboardSummary> {
  const [
    signups,
    activeMemberIds,
    liveRowsBySource,
    posterIdsBySource,
    likeCounts,
    activeSupporters,
    everSupporters,
    consentAnswerTotals,
    consentViewTotals,
    challenges,
  ] = await Promise.all([
    getAllAuthUsers().then(describeSignups),
    getActiveMemberIds({ period: recent, region: ALL_REGIONS }),
    Promise.all(UGC_SOURCES.map(countLiveRows)),
    Promise.all(UGC_SOURCES.map(getPosterIds)),
    getLikeCounts(),
    countActiveSupporters(),
    countEverSupporters(),
    getConsentAnswerTotals(),
    getConsentViewTotals(),
    getChallengePlatformTotals(),
  ]);

  const askedAnswers = consentAnswerTotals.filter((row) => row.regime === 'opt_in');
  const reachOf = (regime: ConsentRegime): ConsentReach => {
    const since = (decision: ConsentDecision) =>
      consentAnswerTotals.find((row) => row.regime === regime && row.decision === decision)
        ?.answersSinceViews ?? 0;
    return {
      views: consentViewTotals.find((row) => row.regime === regime)?.views ?? 0,
      granted: since('granted'),
      denied: since('denied'),
    };
  };

  const accounts = <K extends string>(bucketOf: (signup: (typeof signups)[number]) => K | null) =>
    signups.flatMap((signup) => {
      const bucket = bucketOf(signup);
      return bucket === null ? [] : [{ bucket, count: 1 }];
    });

  return {
    activeMembers: {
      recentlyActive: activeMemberIds.size,
      ugcPosts: {
        total: liveRowsBySource.reduce((total, n) => total + n, 0),
        posters: new Set(posterIdsBySource.flat()).size,
        bySource: UGC_SOURCES.map((source, i) => ({
          bucket: source.name,
          count: liveRowsBySource[i],
        })),
      },
      likes: {
        total: likeCounts.reduce((total, row) => total + row.count, 0),
        byLiker: countByBucket(
          likeCounts.map((row) => ({ bucket: likerKindOf(row.fromVisitor), count: row.count })),
          LIKER_KINDS
        ),
        byTarget: countByBucket(
          likeCounts.map((row) => ({ bucket: row.targetType, count: row.count }))
        ),
      },
      challenges,
    },
    users: {
      total: signups.length,
      byProgress: countByBucket(
        accounts((s) => s.progress),
        SIGNUP_PROGRESS_ORDER
      ),
      byPlatform: countByBucket(
        accounts((s) => s.platform),
        SIGNUP_PLATFORM_BUCKETS
      ),
      byMethod: countByBucket(
        accounts((s) => s.method),
        SIGNUP_METHOD_ORDER
      ),
    },
    supporters: { active: activeSupporters, ever: everSupporters },
    consent: {
      byDecision: countByBucket(
        askedAnswers.map((row) => ({
          bucket: row.decision as ConsentDecision,
          count: row.answers,
        })),
        CONSENT_DECISIONS
      ),
      since: earliest(askedAnswers.map((row) => row.since)),
      reach: { opt_in: reachOf('opt_in'), opt_out: reachOf('opt_out') },
      viewsSince: earliest(consentViewTotals.map((row) => row.since)),
    },
  };
}
