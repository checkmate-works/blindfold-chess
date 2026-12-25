/**
 * Admin Dashboard (管理画面 KPI ダッシュボード, `/admin`)
 *
 * @description
 * What the admin panel opens on, and the daily check on whether the service
 * is growing. The summary on top says where it stands now (members, monthly
 * supporters, posts). Below it, for the selected period: one card per KPI
 * (daily active members, new users, UGC posts, likes, new supporters, the
 * share of cookie-banner answers that agree) with its change from the previous
 * period of the same length, and the selected KPI day by day against that
 * period with what it is made of. For active members, who practised or
 * contributed while signed in (`getActiveMembers`), that is how engaged they
 * are (stickiness, active days, new against returning, the ten most active)
 * and where they are, on a world map and by continent and country.
 *
 * Open moderation work is `/admin/moderation`; the notification bell, which is
 * on every admin page, says when there is something new there.
 *
 * The per-kind breakdown is `/admin/kpi/breakdown`.
 *
 * @flow
 * 1. Pick a period; every figure below the summary follows it.
 * 2. Select a KPI card: the chart, the breakdown and the links below it switch
 *    to that KPI.
 * 3. A link beside the chart's title, or a breakdown row's name, opens the
 *    admin page where what is counted is managed. For new users the row opens
 *    the user list filtered to that row.
 * 4. A circle, continent or country under active members opens the user list
 *    showing the members counted there. A name among the most active opens
 *    that member's page, "All active members" the list of everyone counted.
 * 5. "Full KPI breakdown", under UGC posts, opens the same period split by
 *    kind and status.
 */
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { AdminPageLayout } from '@/app/admin/_components/AdminPageLayout';
import { requireAdminPage } from '@/app/admin/_lib/auth';
import { createSearchParamsCache, parseAsString } from 'nuqs/server';

import type { ConsentDecision } from '@/lib/consent/consent-cookie';

import { ActiveMembersByLocation } from './_components/ActiveMembersByLocation';
import { ActiveMembersEngagement } from './_components/ActiveMembersEngagement';
import { DateRangePicker } from './_components/DateRangePicker';
import type { KpiBreakdownRow } from './_components/KpiBreakdownList';
import { type KpiMetric, KpiOverview } from './_components/KpiOverview';
import { dateKeyOr, daysAgo, previousPeriod, today } from './_lib/date-utils';
import { bucketShare, formatRatio, formatShare } from './_lib/kpi-math';
import {
  type BucketTotals,
  type DashboardMetricKey,
  type LikerKind,
  getActiveMembers,
  getDashboardOverview,
} from './_lib/queries';
import { buildProviderNames } from './users/_lib/provider-filter';
import { buildPlatformNames } from './users/_lib/signup-platform-label';
import type { SignupProgress } from './users/_lib/signup-progress';

const searchParamsCache = createSearchParamsCache({
  from: parseAsString.withDefault(daysAgo(28)),
  to: parseAsString.withDefault(today()),
});

/** Card order, left to right, after active members, which the page opens on. */
const METRIC_ORDER: readonly DashboardMetricKey[] = [
  'newUsers',
  'ugcPosts',
  'likes',
  'newSupporters',
  'consentAnswers',
];

/**
 * The admin list of each UGC source. Positions have two, one per type, so
 * their row links to neither; games and repertoires have none.
 */
const UGC_SOURCE_PAGES: Partial<Record<string, string>> = {
  topic_posts: '/admin/topic_posts',
  chunks: '/admin/chunks',
};

/** The admin list of each likeable kind that has one, by `likes.target_type`. */
const LIKE_TARGET_PAGES: Partial<Record<string, string>> = {
  topic_post: '/admin/topic_posts',
  chunk: '/admin/chunks',
  announcement: '/admin/announcements',
};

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

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const params = await searchParamsCache.parse(searchParams);
  const startDate = dateKeyOr(params.from, daysAgo(28));
  const endDate = dateKeyOr(params.to, today());
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });

  const period = { startDate, endDate };
  const previous = previousPeriod(startDate, endDate);

  const [overview, activeMembers] = await Promise.all([
    getDashboardOverview(period, previous),
    getActiveMembers(period, previous),
  ]);

  const { breakdowns } = overview;
  const providerNames = buildProviderNames(t);
  const platformNames = buildPlatformNames(t);
  const progressNames: Record<SignupProgress, string> = {
    completed: t('dashboardKpi.signupProgressNames.completed'),
    noUsername: t('dashboardKpi.signupProgressNames.noUsername'),
    emailUnconfirmed: t('dashboardKpi.signupProgressNames.emailUnconfirmed'),
  };
  // Every new user is in exactly one row, so what is not completed is incomplete.
  const { newUsers } = overview.metrics;
  const completed = breakdowns.signupProgress.find(({ bucket }) => bucket === 'completed');
  const incompleteShare = formatShare(newUsers.total - (completed?.total ?? 0), newUsers.total);
  const previousIncompleteShare = formatShare(
    newUsers.previousTotal - (completed?.previousTotal ?? 0),
    newUsers.previousTotal
  );
  const sourceNames: Record<(typeof breakdowns.ugcSource)[number]['bucket'], string> = {
    topic_posts: t('dashboardKpi.sourceNames.topic_posts'),
    positions: t('dashboardKpi.sourceNames.positions'),
    chunks: t('dashboardKpi.sourceNames.chunks'),
    games: t('dashboardKpi.sourceNames.games'),
    repertoires: t('dashboardKpi.sourceNames.repertoires'),
    repertoire_lines: t('dashboardKpi.sourceNames.repertoire_lines'),
  };
  const consentDecisionNames: Record<ConsentDecision, string> = {
    granted: t('dashboardKpi.consentDecisionNames.granted'),
    denied: t('dashboardKpi.consentDecisionNames.denied'),
  };
  const likerNames: Record<LikerKind, string> = {
    member: t('dashboardKpi.likerNames.member'),
    visitor: t('dashboardKpi.likerNames.visitor'),
  };
  const likeTargetNames: Record<string, string> = {
    topic_post: t('dashboardKpi.likeTargetNames.topic_post'),
    position: t('dashboardKpi.likeTargetNames.position'),
    chunk: t('dashboardKpi.likeTargetNames.chunk'),
    repertoire: t('dashboardKpi.likeTargetNames.repertoire'),
    game: t('dashboardKpi.likeTargetNames.game'),
    game_comment: t('dashboardKpi.likeTargetNames.game_comment'),
    announcement: t('dashboardKpi.likeTargetNames.announcement'),
    member_joined: t('dashboardKpi.likeTargetNames.member_joined'),
    challenge_rank_update: t('dashboardKpi.likeTargetNames.challenge_rank_update'),
  };

  const visitorLikes = bucketShare(breakdowns.liker, 'visitor');
  const { ugcPosts } = overview.metrics;
  const { activePosters } = overview;

  const users = { href: '/admin/users', label: t('users') };
  const supporters = { href: '/admin/supporters', label: t('supportersTable.title') };
  const userStats = { href: '/admin/users/stats', label: t('userStats') };
  const activityLog = { href: '/admin/activity-log', label: t('activityLog') };

  const details: Record<
    DashboardMetricKey,
    Pick<KpiMetric, 'breakdowns' | 'links' | 'cardNote' | 'chartNote' | 'rate' | 'averageSuffix'>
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
          rows: toRows(breakdowns.signupProgress, progressNames, (progress) =>
            progress === 'completed' ? undefined : '/admin/users?status=anonymous'
          ).map((row) => ({ ...row, lowerIsBetter: row.key !== 'completed' })),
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
          href: `/admin/kpi/breakdown?${new URLSearchParams({ from: startDate, to: endDate })}`,
          label: t('dashboardKpi.fullBreakdown'),
        },
      ],
      breakdowns: [
        {
          key: 'ugc-source',
          title: t('dashboardKpi.ugcBySource'),
          rows: toRows(breakdowns.ugcSource, sourceNames, (source) => UGC_SOURCE_PAGES[source]),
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
          rows: toRows(breakdowns.posterSource, sourceNames, (source) => UGC_SOURCE_PAGES[source]),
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
          rows: toRows(breakdowns.liker, likerNames, () => undefined),
        },
        {
          key: 'like-target',
          title: t('dashboardKpi.likesByTarget'),
          rows: toRows(
            breakdowns.likeTarget,
            likeTargetNames,
            (target) => LIKE_TARGET_PAGES[target]
          ),
        },
      ],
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
          rows: toRows(breakdowns.consentDecision, consentDecisionNames, () => undefined).map(
            (row) => ({ ...row, lowerIsBetter: row.key === 'denied' })
          ),
        },
      ],
    },
    newSupporters: {
      chartNote: t('dashboardKpi.newSupportersNote'),
      links: [supporters],
      breakdowns: [],
    },
  };

  const contentMetrics: KpiMetric[] = METRIC_ORDER.map((key) => {
    const label = t(`dashboardKpi.${key}`);
    return {
      key,
      label: key === 'consentAnswers' ? t('dashboardKpi.cookieConsentRate') : label,
      chartTitle: t('dashboardKpi.perDayTitle', { metric: label }),
      series: overview.metrics[key],
      ...details[key],
    };
  });

  const metrics: KpiMetric[] = [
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
    },
    ...contentMetrics,
  ];

  const summary = [
    { label: t('dashboardKpi.totalUsers'), value: overview.summary.users, href: '/admin/users' },
    {
      label: t('dashboardKpi.activeSupporters'),
      value: overview.summary.activeSupporters,
      href: '/admin/supporters?status=active',
    },
    { label: t('dashboardKpi.totalUgcPosts'), value: overview.summary.ugcPosts },
  ];

  const noComparison = t('dashboardKpi.noComparison');

  return (
    <AdminPageLayout breadcrumbs={[{ label: t('dashboard') }]} contentClassName="space-y-6">
      <section
        aria-labelledby="summary-title"
        className="rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <div className="mb-4 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h2 id="summary-title" className="text-base font-semibold">
            {t('dashboardKpi.summary')}
          </h2>
          <p className="text-xs text-muted-foreground">{t('dashboardKpi.summaryNote')}</p>
        </div>
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
          {summary.map((item) => (
            <div key={item.label}>
              <dt className="text-muted-foreground">
                {item.href ? (
                  <Link href={item.href} className="underline underline-offset-4">
                    {item.label}
                  </Link>
                ) : (
                  item.label
                )}
              </dt>
              <dd className="mt-1 text-2xl font-semibold tabular-nums tracking-tight">
                {item.value.toLocaleString('en')}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section
        aria-labelledby="period-title"
        className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <h2 id="period-title" className="text-base font-semibold">
          {t('dashboardKpi.byPeriod')}
        </h2>
        <DateRangePicker
          startDate={startDate}
          endDate={endDate}
          labels={{
            from: t('dashboardKpi.from'),
            to: t('dashboardKpi.to'),
            today: t('dashboardKpi.today'),
            yesterday: t('dashboardKpi.yesterday'),
            past7days: t('dashboardKpi.past7days'),
            past28days: t('dashboardKpi.past28days'),
            past90days: t('dashboardKpi.past90days'),
          }}
        />
        <p className="text-xs text-muted-foreground">
          {t('dashboardKpi.comparedWith', { from: previous.startDate, to: previous.endDate })}
        </p>
      </section>

      <KpiOverview
        metrics={metrics}
        labels={{
          perDaySuffix: t('dashboardKpi.perDaySuffix'),
          thisPeriod: t('dashboardKpi.thisPeriod'),
          previousPeriod: t('dashboardKpi.previousPeriod'),
          noComparison,
          noData: t('dashboardKpi.noData'),
          relatedPages: t('dashboardKpi.relatedPages'),
        }}
      />
    </AdminPageLayout>
  );
}
