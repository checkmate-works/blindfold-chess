/**
 * KPI Breakdown (KPI 内訳, `/admin/kpi/breakdown`)
 *
 * @description
 * The KPI dashboard's figures for one period in full: every UGC source split
 * by its kind or status, and posts per active poster. Reached from the KPI
 * dashboard (`/admin`), which shows only the headline numbers; `from` / `to`
 * carry its period over.
 */
import { getTranslations } from 'next-intl/server';

import { AdminPageLayout } from '@/app/admin/_components/AdminPageLayout';
import { requireAdminPage } from '@/app/admin/_lib/auth';
import { createSearchParamsCache, parseAsString } from 'nuqs/server';

import { DateRangePicker } from '../../_components/DateRangePicker';
import { KpiSummaryTable } from '../../_components/KpiSummaryTable';
import { dateKeyOr, daysAgo, today } from '../../_lib/date-utils';
import { getKpiSummary, getNewUsersPerDay, getPostsPerDay } from '../../_lib/queries';

const searchParamsCache = createSearchParamsCache({
  from: parseAsString.withDefault(daysAgo(28)),
  to: parseAsString.withDefault(today()),
});

export default async function AdminKpiBreakdownPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminPage();

  const params = await searchParamsCache.parse(searchParams);
  const startDate = dateKeyOr(params.from, daysAgo(28));
  const endDate = dateKeyOr(params.to, today());
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });

  const [newUsersData, postsData] = await Promise.all([
    getNewUsersPerDay(startDate, endDate),
    getPostsPerDay(startDate, endDate),
  ]);

  const kpiSummary = await getKpiSummary({
    startDate,
    endDate,
    usersTotalInPeriod: newUsersData.total,
    ugcTotalInPeriod: postsData.total,
  });

  return (
    <AdminPageLayout
      breadcrumbs={[
        { label: t('dashboard'), href: '/admin' },
        { label: t('dashboardKpi.breakdownTitle') },
      ]}
      contentClassName="space-y-6"
    >
      <div className="rounded-lg border border-border bg-card p-4">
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
      </div>

      <section aria-label={t('dashboardKpi.summaryTable.title')} className="min-w-0">
        <KpiSummaryTable
          data={kpiSummary}
          labels={{
            category: t('dashboardKpi.summaryTable.category'),
            metric: t('dashboardKpi.summaryTable.metric'),
            value: t('dashboardKpi.summaryTable.value'),
            users: t('dashboardKpi.summaryTable.users'),
            ugcPosts: t('dashboardKpi.summaryTable.ugcPosts'),
            likes: t('dashboardKpi.summaryTable.likes'),
            avgPerDay: t('dashboardKpi.summaryTable.avgPerDay'),
            avgPerActivePoster: t('dashboardKpi.summaryTable.avgPerActivePoster'),
            avgPerActivePosterHelp: {
              title: t('dashboardKpi.summaryTable.help.avgPerActivePoster.title'),
              description: t('dashboardKpi.summaryTable.help.avgPerActivePoster.description'),
              ariaLabel: t('dashboardKpi.summaryTable.help.avgPerActivePoster.ariaLabel'),
            },
            total: t('dashboardKpi.summaryTable.total'),
            sourceLabels: {
              topic_posts: t('dashboardKpi.summaryTable.sources.topic_posts'),
              positions: t('dashboardKpi.summaryTable.sources.positions'),
              chunks: t('dashboardKpi.summaryTable.sources.chunks'),
              games: t('dashboardKpi.summaryTable.sources.games'),
              repertoires: t('dashboardKpi.summaryTable.sources.repertoires'),
              repertoire_lines: t('dashboardKpi.summaryTable.sources.repertoire_lines'),
            },
            breakdownLabels: {
              'topic_posts.opening': t('dashboardKpi.summaryTable.breakdowns.topic_posts.opening'),
              'topic_posts.square': t('dashboardKpi.summaryTable.breakdowns.topic_posts.square'),
              'topic_posts.chunk': t('dashboardKpi.summaryTable.breakdowns.topic_posts.chunk'),
              'topic_posts.position_memory': t(
                'dashboardKpi.summaryTable.breakdowns.topic_posts.position_memory'
              ),
              'topic_posts.position_puzzle': t(
                'dashboardKpi.summaryTable.breakdowns.topic_posts.position_puzzle'
              ),
              'topic_posts.repertoire': t(
                'dashboardKpi.summaryTable.breakdowns.topic_posts.repertoire'
              ),
              'topic_posts.repertoire_move': t(
                'dashboardKpi.summaryTable.breakdowns.topic_posts.repertoire_move'
              ),
              'topic_posts.announcement': t(
                'dashboardKpi.summaryTable.breakdowns.topic_posts.announcement'
              ),
              'positions.memory': t('dashboardKpi.summaryTable.breakdowns.positions.memory'),
              'positions.puzzle': t('dashboardKpi.summaryTable.breakdowns.positions.puzzle'),
              'chunks.draft': t('dashboardKpi.summaryTable.breakdowns.chunks.draft'),
              'chunks.published': t('dashboardKpi.summaryTable.breakdowns.chunks.published'),
              'games.stockfish': t('dashboardKpi.summaryTable.breakdowns.games.stockfish'),
              'games.maia': t('dashboardKpi.summaryTable.breakdowns.games.maia'),
              'repertoires.building': t(
                'dashboardKpi.summaryTable.breakdowns.repertoires.building'
              ),
              'repertoires.public': t('dashboardKpi.summaryTable.breakdowns.repertoires.public'),
              'repertoires.followers_only': t(
                'dashboardKpi.summaryTable.breakdowns.repertoires.followers_only'
              ),
              'repertoires.private': t('dashboardKpi.summaryTable.breakdowns.repertoires.private'),
              'repertoire_lines.building': t(
                'dashboardKpi.summaryTable.breakdowns.repertoire_lines.building'
              ),
              'repertoire_lines.public': t(
                'dashboardKpi.summaryTable.breakdowns.repertoire_lines.public'
              ),
              'repertoire_lines.followers_only': t(
                'dashboardKpi.summaryTable.breakdowns.repertoire_lines.followers_only'
              ),
              'repertoire_lines.private': t(
                'dashboardKpi.summaryTable.breakdowns.repertoire_lines.private'
              ),
            },
          }}
        />
      </section>
    </AdminPageLayout>
  );
}
