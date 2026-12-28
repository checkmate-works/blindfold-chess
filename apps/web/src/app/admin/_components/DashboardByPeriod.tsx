import { getTranslations } from 'next-intl/server';

import { type PeriodRange, bucketShare, formatRatio, formatShare } from '../_lib/kpi-math';
import {
  LIKE_TARGET_PAGES,
  UGC_SOURCE_PAGES,
  buildChallengePlatformNames,
  buildKpiNames,
  signupProgressHref,
} from '../_lib/kpi-names';
import {
  type BucketTotals,
  type DashboardMetricKey,
  getActiveMembers,
  getDashboardOverview,
  sumAttempts,
} from '../_lib/queries';
import { recordedResultsHref } from '../challenge-results/_lib/list-href';
import { buildProviderNames } from '../users/_lib/provider-filter';
import { buildPlatformNames } from '../users/_lib/signup-platform-label';
import { USER_STATS_HREF } from '../users/_lib/stats-charts';
import { ActiveMembersByLocation } from './ActiveMembersByLocation';
import { ActiveMembersEngagement } from './ActiveMembersEngagement';
import { ChallengePlatformTable } from './ChallengePlatformTable';
import type { KpiBreakdownRow } from './KpiBreakdownList';
import { type KpiCategory, type KpiMetric, KpiOverview } from './KpiOverview';

/** A share as text, "—" for a period with nothing to take a share of. */
function shareText(share: number | null): string {
  return share === null ? '—' : formatRatio(share);
}

/** A kind without a name yet shows its identifier rather than nothing. */
function toRows<K extends string>(
  totals: readonly BucketTotals<K>[],
  names: Partial<Record<K, string>>,
  hrefOf: (bucket: K) => string | undefined
): KpiBreakdownRow[] {
  return totals.map(({ bucket, total, previousTotal }) => ({
    key: bucket,
    label: names[bucket] ?? bucket,
    href: hrefOf(bucket),
    total,
    previousTotal,
  }));
}

/**
 * The dashboard's period view: one card per KPI category with its change from
 * `previous`, and the selected KPI day by day with what it is made of.
 */
export async function DashboardByPeriod({
  period,
  previous,
}: {
  period: PeriodRange;
  previous: PeriodRange;
}) {
  const [t, overview, activeMembers] = await Promise.all([
    getTranslations({ locale: 'en', namespace: 'Admin' }),
    getDashboardOverview(period, previous),
    getActiveMembers(period, previous),
  ]);

  const { breakdowns } = overview;
  const providerNames = buildProviderNames(t);
  const platformNames = buildPlatformNames(t);
  const names = buildKpiNames(t);

  // Every new user is in exactly one row, so what is not completed is incomplete.
  const { newUsers } = overview.metrics;
  const completed = breakdowns.signupProgress.find(({ bucket }) => bucket === 'completed');
  const incompleteShare = formatShare(newUsers.total - (completed?.total ?? 0), newUsers.total);
  const previousIncompleteShare = formatShare(
    newUsers.previousTotal - (completed?.previousTotal ?? 0),
    newUsers.previousTotal
  );
  const visitorLikes = bucketShare(breakdowns.liker, 'visitor');
  const { ugcPosts } = overview.metrics;
  const { activePosters, challengePlatforms } = overview;
  const challengeCounts = sumAttempts(challengePlatforms);
  const challengeFinishRate = formatShare(challengeCounts.finished, challengeCounts.started);

  const users = { href: '/admin/users', label: t('users') };
  const supporters = { href: '/admin/supporters', label: t('supportersTable.title') };
  const userStats = { href: USER_STATS_HREF, label: t('userStats') };
  const activityLog = { href: '/admin/activity-log', label: t('activityLog') };

  const details: Record<
    DashboardMetricKey,
    Pick<
      KpiMetric,
      'breakdowns' | 'detail' | 'links' | 'cardNote' | 'chartNote' | 'rate' | 'averageSuffix'
    >
  > = {
    newUsers: {
      links: [users, userStats],
      breakdowns: [
        {
          key: 'signup-progress',
          title: t('dashboardKpi.newUsersByProgress'),
          summary: t('dashboardKpi.incompleteShare', {
            share: incompleteShare ?? '—',
            previous: previousIncompleteShare ?? '—',
          }),
          note: t('dashboardKpi.newUsersByProgressNote'),
          rows: toRows(breakdowns.signupProgress, names.progress, signupProgressHref).map(
            (row) => ({ ...row, lowerIsBetter: row.key !== 'completed' })
          ),
        },
        {
          key: 'signup-platform',
          title: t('dashboardKpi.newUsersByPlatform'),
          note: t('dashboardKpi.newUsersByPlatformNote'),
          rows: toRows(
            breakdowns.signupPlatform,
            platformNames,
            (platform) => `/admin/users?platform=${platform}`
          ),
        },
        {
          key: 'signup-method',
          title: t('dashboardKpi.newUsersByMethod'),
          rows: toRows(
            breakdowns.signupMethod,
            providerNames,
            (method) => `/admin/users?provider=${method}`
          ),
        },
      ],
    },
    ugcPosts: {
      cardNote: t('dashboardKpi.activePostersCount', { count: activePosters.total }),
      links: [
        { href: '/admin/topic_posts', label: t('topicPosts.navLabel') },
        { href: '/admin/positions/memory', label: t('positionMemory') },
        { href: '/admin/positions/puzzle', label: t('puzzle') },
        { href: '/admin/chunks', label: t('chunks') },
        {
          href: `/admin/kpi/breakdown?${new URLSearchParams({ from: period.startDate, to: period.endDate })}`,
          label: t('dashboardKpi.fullBreakdown'),
        },
      ],
      breakdowns: [
        {
          key: 'ugc-source',
          title: t('dashboardKpi.ugcBySource'),
          rows: toRows(breakdowns.ugcSource, names.ugcSource, (source) => UGC_SOURCE_PAGES[source]),
        },
        {
          key: 'poster-source',
          title: t('dashboardKpi.postersBySource'),
          summary: t('dashboardKpi.activePostersSummary', {
            count: activePosters.total,
            previous: activePosters.previousTotal,
            average:
              activePosters.total === 0 ? '—' : (ugcPosts.total / activePosters.total).toFixed(1),
          }),
          note: t('dashboardKpi.postersBySourceNote'),
          rows: toRows(
            breakdowns.posterSource,
            names.ugcSource,
            (source) => UGC_SOURCE_PAGES[source]
          ),
        },
      ],
    },
    likes: {
      cardNote:
        visitorLikes.share === null
          ? undefined
          : t('dashboardKpi.fromVisitorsCard', { share: shareText(visitorLikes.share) }),
      links: [{ ...activityLog, href: `${activityLog.href}?action=like` }],
      breakdowns: [
        {
          key: 'liker',
          title: t('dashboardKpi.likesByLiker'),
          summary: t('dashboardKpi.visitorShare', {
            share: shareText(visitorLikes.share),
            previous: shareText(visitorLikes.previousShare),
          }),
          rows: toRows(breakdowns.liker, names.liker, () => undefined),
        },
        {
          key: 'like-target',
          title: t('dashboardKpi.likesByTarget'),
          rows: toRows(
            breakdowns.likeTarget,
            names.likeTarget,
            (target) => LIKE_TARGET_PAGES[target]
          ),
        },
      ],
    },
    challenges: {
      cardNote:
        challengeFinishRate === null
          ? undefined
          : t('dashboardKpi.finishedCard', { share: challengeFinishRate }),
      chartNote: t('dashboardKpi.challengesNote'),
      links: [{ href: '/admin/challenge-results', label: t('challengeResults.navLabel') }],
      breakdowns: [
        {
          key: 'challenge-platform',
          title: t('dashboardKpi.challengesByPlatform'),
          note: t('dashboardKpi.challengesByPlatformNote'),
          rows: toRows(breakdowns.challengePlatform, buildChallengePlatformNames(t), (platform) =>
            recordedResultsHref({ platform, period })
          ),
        },
      ],
      detail: (
        <section
          aria-labelledby="challenge-outcomes"
          className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5"
        >
          <h2 id="challenge-outcomes" className="mb-4 text-base font-semibold">
            {t('dashboardKpi.challengeOutcomes')}
          </h2>
          <ChallengePlatformTable rows={challengePlatforms} period={period} />
        </section>
      ),
    },
    consentAnswers: {
      rate: bucketShare(breakdowns.consentDecision, 'granted'),
      averageSuffix: t('dashboardKpi.averageAnswers'),
      chartNote: t('dashboardKpi.cookieConsentNote'),
      links: [],
      breakdowns: [
        {
          key: 'consent-decision',
          title: t('dashboardKpi.consentByDecision'),
          rows: toRows(breakdowns.consentDecision, names.consentDecision, () => undefined).map(
            (row) => ({ ...row, lowerIsBetter: row.key === 'denied' })
          ),
        },
        {
          key: 'consent-views',
          title: t('dashboardKpi.consentViews'),
          rows: toRows(breakdowns.consentViews, names.consentRegime, () => undefined),
        },
        {
          key: 'consent-notice-decision',
          title: t('dashboardKpi.consentNoticeByDecision'),
          rows: toRows(
            breakdowns.consentNoticeDecision,
            names.consentNoticeDecision,
            () => undefined
          ).map((row) => ({ ...row, lowerIsBetter: row.key === 'denied' })),
        },
      ],
    },
    newSupporters: {
      chartNote: t('dashboardKpi.newSupportersNote'),
      links: [supporters],
      breakdowns: [],
    },
  };

  const metricOf = (key: DashboardMetricKey): KpiMetric => {
    const label = t(`dashboardKpi.${key}`);
    return {
      key,
      label: key === 'consentAnswers' ? t('dashboardKpi.cookieConsentRate') : label,
      chartTitle: t('dashboardKpi.perDayTitle', { metric: label }),
      series: overview.metrics[key],
      ...details[key],
    };
  };

  const categories: KpiCategory[] = [
    {
      key: 'activeMembers',
      label: t('dashboardKpi.activeMembers'),
      chartTitle: t('dashboardKpi.dauTitle'),
      averageSuffix: t('dashboardKpi.averageDau'),
      series: activeMembers.series,
      links: [users, userStats],
      breakdowns: [],
      detail: (
        <>
          <ActiveMembersEngagement engagement={activeMembers.engagement} period={period} />
          <ActiveMembersByLocation
            locations={activeMembers.locations}
            recordsSince={activeMembers.recordsSince}
            period={period}
          />
        </>
      ),
      // What active members do, so under them rather than beside them.
      children: [metricOf('ugcPosts'), metricOf('likes'), metricOf('challenges')],
    },
    metricOf('newUsers'),
    metricOf('newSupporters'),
    metricOf('consentAnswers'),
  ];

  return (
    <KpiOverview
      categories={categories}
      labels={{
        perDaySuffix: t('dashboardKpi.perDaySuffix'),
        thisPeriod: t('dashboardKpi.thisPeriod'),
        previousPeriod: t('dashboardKpi.previousPeriod'),
        noComparison: t('dashboardKpi.noComparison'),
        noData: t('dashboardKpi.noData'),
        relatedPages: t('dashboardKpi.relatedPages'),
      }}
    />
  );
}
