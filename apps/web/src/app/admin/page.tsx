/**
 * Admin Dashboard (管理画面 KPI ダッシュボード, `/admin`)
 *
 * @description
 * What the admin panel opens on, and the daily check on whether the service
 * is growing. A switch on top chooses between two views of the same four
 * categories: active members (with UGC posts, likes and challenges under them), users,
 * supporters and the cookie banner's consent rate.
 *
 * - By Period, which it opens on: each figure for the selected period with its
 *   change from the previous period of the same length, and the selected KPI
 *   day by day against that period with what it is made of. For active
 *   members, who practised or contributed while signed in
 *   (`getActiveMembers`), that is how engaged they are (stickiness, active
 *   days, new against returning, the ten most active) and where they are, on a
 *   world map and by continent and country.
 * - Summary: the totals up to now, each with what it is made of, and the
 *   members by country on a map, and by belt rank, level or current streak.
 *
 * Open moderation work is `/admin/moderation`; the notification bell, which is
 * on every admin page, says when there is something new there.
 *
 * The per-kind breakdown is `/admin/kpi/breakdown`.
 *
 * @flow
 * 1. Pick a period; every figure of the period view follows it.
 * 2. Select a KPI card: the chart, the breakdown and the links below it switch
 *    to that KPI. Active members also open a row of tabs, for UGC posts,
 *    likes and challenges started.
 * 3. A link beside the chart's title, or a breakdown row's name, opens the
 *    admin page where what is counted is managed. For new users the row opens
 *    the user list filtered to that row. For challenges a platform's name and
 *    its recorded count open the results recorded from it in the period.
 * 4. A circle, continent or country under active members opens the user list
 *    showing the members counted there. A name among the most active opens
 *    that member's page, "All active members" the list of everyone counted.
 * 5. "Full KPI breakdown", under UGC posts, opens the same period split by
 *    kind and status.
 * 6. Switch to Summary for the totals, and back: the period and the KPI
 *    selected before are kept.
 * 7. In the summary, a tab under Users switches the chart of the members, and
 *    a click on a bar opens the user list filtered to that bar. A circle or
 *    country on the map above them does the same.
 */
import { getTranslations } from 'next-intl/server';

import { AdminPageLayout } from '@/app/admin/_components/AdminPageLayout';
import { requireAdminPage } from '@/app/admin/_lib/auth';
import { createSearchParamsCache, parseAsString, parseAsStringLiteral } from 'nuqs/server';

import { DashboardByPeriod } from './_components/DashboardByPeriod';
import { DashboardSummary } from './_components/DashboardSummary';
import { DashboardViewSwitch } from './_components/DashboardViewSwitch';
import { DateRangePicker } from './_components/DateRangePicker';
import { DASHBOARD_VIEWS, DEFAULT_DASHBOARD_VIEW } from './_lib/dashboard-view';
import { dateKeyOr, daysAgo, previousPeriod, today } from './_lib/date-utils';
import { DEFAULT_STATS_CHART, STATS_CHART_IDS } from './users/_lib/stats-charts';

const searchParamsCache = createSearchParamsCache({
  view: parseAsStringLiteral(DASHBOARD_VIEWS).withDefault(DEFAULT_DASHBOARD_VIEW),
  chart: parseAsStringLiteral(STATS_CHART_IDS).withDefault(DEFAULT_STATS_CHART),
  from: parseAsString.withDefault(daysAgo(28)),
  to: parseAsString.withDefault(today()),
});

export default async function AdminDashboardPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const { view, chart, from, to } = await searchParamsCache.parse(searchParams);
  const period = { startDate: dateKeyOr(from, daysAgo(28)), endDate: dateKeyOr(to, today()) };
  const previous = previousPeriod(period.startDate, period.endDate);
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });

  return (
    <AdminPageLayout breadcrumbs={[{ label: t('dashboard') }]} contentClassName="space-y-4">
      <div className="space-y-4 rounded-lg border border-border bg-card p-4 sm:p-5">
        <DashboardViewSwitch
          labels={{
            group: t('dashboardKpi.viewSwitch'),
            period: t('dashboardKpi.byPeriod'),
            summary: t('dashboardKpi.summary'),
          }}
        />
        {view === 'summary' ? (
          <p className="text-xs text-muted-foreground">{t('dashboardKpi.summaryNote')}</p>
        ) : (
          <>
            <DateRangePicker
              startDate={period.startDate}
              endDate={period.endDate}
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
          </>
        )}
      </div>

      {view === 'summary' ? (
        <DashboardSummary chart={chart} />
      ) : (
        <DashboardByPeriod period={period} previous={previous} />
      )}
    </AdminPageLayout>
  );
}
