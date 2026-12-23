/**
 * KPI Dashboard (KPI ダッシュボード, `/admin/kpi`)
 *
 * @description
 * The daily check on whether the service is growing: one card per KPI (daily
 * active members, new users, UGC posts, likes, active posters) with its
 * change from the previous period of the same length, the selected KPI day by
 * day against that period, where the active members are on a world map and by
 * continent and country, UGC posts by source, and the all-time totals.
 *
 * Active members are those who finished a practice while signed in
 * (`getActiveMembers`); their country is that of their device's time zone,
 * not the one on their profile, which is optional.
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

import { countryCodeToFlag } from '@/lib/countries';

import { ActiveMemberMap } from '../_components/ActiveMemberMap';
import { DateRangePicker } from '../_components/DateRangePicker';
import { type KpiMetric, KpiOverview } from '../_components/KpiOverview';
import { MetricHelpButton } from '../_components/MetricHelpButton';
import { RankedCountList } from '../_components/RankedCountList';
import { UgcBySourceList } from '../_components/UgcBySourceList';
import { countryName } from '../_lib/country-name';
import { dateKeyOr, daysAgo, previousPeriod, today } from '../_lib/date-utils';
import { type DashboardMetricKey, getActiveMembers, getDashboardOverview } from '../_lib/queries';

const searchParamsCache = createSearchParamsCache({
  from: parseAsString.withDefault(daysAgo(28)),
  to: parseAsString.withDefault(today()),
});

/** Card order, left to right, after active members, which the chart opens on. */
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

  const [overview, activeMembers] = await Promise.all([
    getDashboardOverview(period, previous),
    getActiveMembers(period, previous),
  ]);
  const { countries, continents, withoutCountry } = activeMembers.locations;

  const contentMetrics: KpiMetric[] = METRIC_ORDER.map((key) => {
    const label = t(`dashboardKpi.${key}`);
    return {
      key,
      label,
      chartTitle: t('dashboardKpi.perDayTitle', { metric: label }),
      series: overview.metrics[key],
    };
  });

  const metrics: KpiMetric[] = [
    {
      key: 'activeMembers',
      label: t('dashboardKpi.activeMembers'),
      chartTitle: t('dashboardKpi.dauTitle'),
      averageSuffix: t('dashboardKpi.averageDau'),
      series: activeMembers.series,
    },
    ...contentMetrics,
  ];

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
        aria-labelledby="active-members-title"
        className="min-w-0 rounded-lg border border-border bg-card p-4 sm:p-5"
      >
        <div className="flex items-center gap-2">
          <h2 id="active-members-title" className="text-base font-semibold">
            {t('dashboardKpi.activeMembersByLocation')}
          </h2>
          <MetricHelpButton
            title={t('dashboardKpi.activeMembers')}
            description={t('dashboardKpi.activeMembersHelp')}
            ariaLabel={t('dashboardKpi.activeMembersHelpLabel')}
          />
        </div>
        <p className="mt-1 mb-4 text-xs text-muted-foreground">
          {t('dashboardKpi.countriesReached', { count: countries.length })}
          {activeMembers.recordsSince &&
            ` · ${t('dashboardKpi.recordedSince', { date: activeMembers.recordsSince })}`}
        </p>
        <ActiveMemberMap
          countries={countries}
          label={t('dashboardKpi.mapLabel')}
          membersLabel={t('dashboardKpi.mapMembers')}
        />
        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-semibold">{t('dashboardKpi.byContinent')}</h3>
            <RankedCountList
              rows={continents.map(({ continent, count }) => ({
                key: continent,
                label: t(`dashboardKpi.continents.${continent}`),
                count,
              }))}
            />
          </div>
          <div className="min-w-0">
            <h3 className="mb-3 text-sm font-semibold">{t('dashboardKpi.byCountry')}</h3>
            {countries.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('dashboardKpi.noData')}</p>
            ) : (
              <div
                className="max-h-80 overflow-y-auto pr-2"
                tabIndex={0}
                role="region"
                aria-label={t('dashboardKpi.byCountry')}
              >
                <RankedCountList
                  rows={countries.map(({ country, count }) => ({
                    key: country,
                    label: `${countryCodeToFlag(country)} ${countryName(country)}`,
                    count,
                  }))}
                />
              </div>
            )}
            {withoutCountry > 0 && (
              <p className="mt-3 text-xs text-muted-foreground">
                {t('dashboardKpi.withoutCountry', { count: withoutCountry })}
              </p>
            )}
          </div>
        </div>
      </section>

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
