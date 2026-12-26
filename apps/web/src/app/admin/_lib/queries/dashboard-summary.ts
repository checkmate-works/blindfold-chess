import { and, count, eq, isNotNull, min, sql, sum } from 'drizzle-orm';

import type { ConsentDecision } from '@/lib/consent/consent-cookie';
import { consentAnswerCounts, db, likes, profiles, subscriptions } from '@/lib/db';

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
import {
  CONSENT_DECISIONS,
  LIKER_KINDS,
  type LikerKind,
  fromVisitorExpr,
  likerKindOf,
} from './dashboard-overview';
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
    byDecision: BucketCount<ConsentDecision>[];
    /** The first day an answer was counted, or null when none has been. */
    since: string | null;
  };
};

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

async function getConsentTotals(): Promise<
  { decision: string; answers: number; since: string | null }[]
> {
  const c = consentAnswerCounts;
  return db
    .select({
      decision: c.decision,
      answers: sum(c.answers).mapWith(Number),
      since: min(c.day),
    })
    .from(c)
    .groupBy(c.decision);
}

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
    consentTotals,
    challenges,
  ] = await Promise.all([
    getAllAuthUsers().then(describeSignups),
    getActiveMemberIds({ period: recent, region: ALL_REGIONS }),
    Promise.all(UGC_SOURCES.map(countLiveRows)),
    Promise.all(UGC_SOURCES.map(getPosterIds)),
    getLikeCounts(),
    countActiveSupporters(),
    countEverSupporters(),
    getConsentTotals(),
    getChallengePlatformTotals(),
  ]);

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
        consentTotals.map((row) => ({
          bucket: row.decision as ConsentDecision,
          count: row.answers,
        })),
        CONSENT_DECISIONS
      ),
      since: consentTotals.reduce<string | null>(
        (first, { since }) => (since !== null && (first === null || since < first) ? since : first),
        null
      ),
    },
  };
}
