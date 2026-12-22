/**
 * KPI Dashboard (KPI ダッシュボード, `/admin/kpi`)
 *
 * @description
 * The daily check on whether the service is growing: one card per KPI (new
 * users, UGC posts, likes, active posters) with its change from the previous
 * period of the same length, the selected KPI day by day against that
 * period, UGC posts by source, and the all-time totals.
 *
 * It is not what the admin panel opens on: `/admin` is the moderation
 * overview, because open decisions are urgent and growth figures are not.
 * The per-kind breakdown is `/admin/kpi/breakdown`, a path below this one so
 * that the sidebar, which marks the link whose path the current one descends
 * from, goes on marking this page as the place the reader is in. The paths
 * these two pages had before (`/admin` for this one) do not redirect: only
 * admins used them, from links inside the panel.
 *
 * @flow
 * 1. Pick a period; every figure but the all-time totals follows it.
 * 2. Select a KPI card to see it day by day.
 * 3. "Full KPI breakdown" opens the same period split by kind and status.
 */
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';

import { AdminPageLayout } from '@/app/admin/_components/AdminPageLayout';
import { requireAdminPage } from '@/app/admin/_lib/auth';
import { createSearchParamsCache, parseAsString } from 'nuqs/server';

import { DateRangePicker } from '../_components/DateRangePicker';
import { type KpiMetric, KpiOverview } from '../_components/KpiOverview';
import { UgcBySourceList } from '../_components/UgcBySourceList';
import { dateKeyOr, daysAgo, previousPeriod, today } from '../_lib/date-utils';
import { type DashboardMetricKey, getDashboardOverview } from '../_lib/queries';

const searchParamsCache = createSearchParamsCache({
  from: parseAsString.withDefault(daysAgo(28)),
  to: parseAsString.withDefault(today()),
});

/** Card order, left to right; the first is the one the chart opens on. */
const METRIC_ORDER: readonly DashboardMetricKey[] = [
  'newUsers',
  'ugcPosts',
  'likes',
  'activePosters',
];

export default async function AdminKpiDashboardPage({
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

  const overview = await getDashboardOverview(period, previous);

  const metrics: KpiMetric[] = METRIC_ORDER.map((key) => {
    const label = t(`dashboardKpi.${key}`);
    return {
      key,
      label,
      chartTitle: t('dashboardKpi.perDayTitle', { metric: label }),
      series: overview.metrics[key],
    };
  });

  const allTime = [
    { label: t('dashboardKpi.totalUsers'), value: overview.allTime.users },
    { label: t('dashboardKpi.totalUgcPosts'), value: overview.allTime.ugcPosts },
    { label: t('dashboardKpi.activeSupporters'), value: overview.allTime.activeSupporters },
  ];

  const noComparison = t('dashboardKpi.noComparison');

  return (
    <AdminPageLayout breadcrumbs={[{ label: 'KPI' }]} contentClassName="space-y-6">
      <div className="rounded-lg border border-border bg-card p-4">
        <DateRangePicker
          startDate={startDate}
          endDate={endDate}
          labels={{
            from: t('dashboardKpi.from'),
            to: t('dashboardKpi.to'),
            past7days: t('dashboardKpi.past7days'),
            past28days: t('dashboardKpi.past28days'),
            past90days: t('dashboardKpi.past90days'),
          }}
        />
        <p className="mt-3 text-xs text-muted-foreground">
          {t('dashboardKpi.comparedWith', { from: previous.startDate, to: previous.endDate })}
        </p>
      </div>

      <KpiOverview
        metrics={metrics}
        labels={{
          perDaySuffix: t('dashboardKpi.perDaySuffix'),
          thisPeriod: t('dashboardKpi.thisPeriod'),
          previousPeriod: t('dashboardKpi.previousPeriod'),
          noComparison,
          noData: t('dashboardKpi.noData'),
        }}
      />

      <section
        aria-labelledby="ugc-by-source-title"
        className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <h2 id="ugc-by-source-title" className="mb-4 text-base font-semibold">
          {t('dashboardKpi.ugcBySource')}
        </h2>
        <UgcBySourceList
          rows={overview.ugcBySource}
          noComparisonLabel={noComparison}
          sourceLabels={{
            topic_posts: t('dashboardKpi.sourceNames.topic_posts'),
            positions: t('dashboardKpi.sourceNames.positions'),
            chunks: t('dashboardKpi.sourceNames.chunks'),
            games: t('dashboardKpi.sourceNames.games'),
            repertoires: t('dashboardKpi.sourceNames.repertoires'),
            repertoire_lines: t('dashboardKpi.sourceNames.repertoire_lines'),
          }}
        />
        <Link
          href={{ pathname: '/admin/kpi/breakdown', query: { from: startDate, to: endDate } }}
          className="mt-4 inline-block text-sm font-medium underline underline-offset-4"
        >
          {t('dashboardKpi.fullBreakdown')}
        </Link>
      </section>

      <section
        aria-labelledby="all-time-title"
        className="rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <h2 id="all-time-title" className="mb-4 text-base font-semibold">
          {t('dashboardKpi.allTime')}
        </h2>
        <dl className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-3">
          {allTime.map((item) => (
            <div key={item.label}>
              <dt className="text-muted-foreground">{item.label}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">
                {item.value.toLocaleString('en')}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </AdminPageLayout>
  );
}
