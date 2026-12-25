import { getTranslations } from 'next-intl/server';

import type { ServerTranslator } from '@/i18n/translator';

import { createAdminClient } from '@/lib/supabase/admin';

import { buildLevelBucketNames } from '../_lib/level-names';
import {
  fetchCountryStats,
  fetchLevelStats,
  fetchRankStats,
  fetchStreakStats,
} from '../_lib/queries';
import { buildRankNames } from '../_lib/rank-names';
import { STATS_POPULATION, type StatsChartId } from '../_lib/stats-charts';
import { buildStreakBucketNames } from '../_lib/streak-names';
import { BucketBarChart } from './BucketBarChart';
import { CountryBarChart } from './CountryBarChart';
import { RankBarChart } from './RankBarChart';
import { StatsChartNav } from './StatsChartNav';
import { UserStatsTabs } from './UserStatsTabs';

const CHART_TITLE_KEY: Record<StatsChartId, string> = {
  country: 'stats.usersByCountry',
  rank: 'stats.usersByRank',
  level: 'stats.usersByLevel',
  streak: 'stats.usersByStreak',
};

/**
 * How the members are distributed, one chart per tab, so only the chosen
 * chart's data is fetched and rendered. Every chart is sliced from the same
 * population ({@link STATS_POPULATION}), so the counts agree across tabs, and
 * each sits behind a `StatsChartNav` so a bar click opens the users list
 * filtered to that bar.
 *
 * Tabs replaced a single page of all the charts with a jump nav: the page had
 * grown too long to scan, and the admin reads one distribution at a time.
 */
export async function UserStatsCharts({ chart }: { chart: StatsChartId }) {
  const t = await getTranslations({ locale: 'en', namespace: 'Admin' });

  return (
    <div className="space-y-4">
      <UserStatsTabs
        labels={{
          group: t('stats.chartTabs'),
          country: t('stats.tabs.country'),
          rank: t('stats.tabs.rank'),
          level: t('stats.tabs.level'),
          streak: t('stats.tabs.streak'),
        }}
      />
      <section aria-labelledby="user-stats-chart">
        {/* Admin.stats.usersByCountry, Admin.stats.usersByRank, Admin.stats.usersByLevel, Admin.stats.usersByStreak (CHART_TITLE_KEY) */}
        <h3 id="user-stats-chart" className="mb-1 text-sm font-semibold">
          {t(CHART_TITLE_KEY[chart])}
        </h3>
        <p className="mb-4 text-xs text-muted-foreground">{t('stats.population')}</p>
        <ChartPanel chart={chart} t={t} />
      </section>
    </div>
  );
}

/** The chosen chart's help text (if any), data fetch and chart. */
async function ChartPanel({ chart, t }: { chart: StatsChartId; t: ServerTranslator }) {
  const adminClient = createAdminClient();
  const labels = { noData: t('stats.noData'), users: t('stats.users') };

  switch (chart) {
    case 'country': {
      const data = await fetchCountryStats(adminClient, STATS_POPULATION);
      return (
        <div className="mt-4">
          <StatsChartNav type="country">
            <CountryBarChart
              data={data}
              labels={{ ...labels, unknown: t('stats.unknownCountry') }}
            />
          </StatsChartNav>
        </div>
      );
    }
    case 'rank': {
      const data = await fetchRankStats(adminClient, STATS_POPULATION);
      return (
        <div className="mt-4">
          <StatsChartNav type="rank">
            <RankBarChart data={data} labels={labels} rankNames={buildRankNames(t)} />
          </StatsChartNav>
        </div>
      );
    }
    case 'level': {
      const data = await fetchLevelStats(adminClient, STATS_POPULATION);
      return (
        <>
          <p className="text-sm text-muted-foreground mb-4">{t('stats.usersByLevelHelp')}</p>
          <StatsChartNav type="level">
            <BucketBarChart data={data} labels={labels} bucketNames={buildLevelBucketNames(t)} />
          </StatsChartNav>
        </>
      );
    }
    case 'streak': {
      const { summary, buckets } = await fetchStreakStats(adminClient, STATS_POPULATION);
      const streakSummary = [
        { label: t('stats.streakSummary.activeStreaks'), value: summary.activeStreaks },
        { label: t('stats.streakSummary.practisedToday'), value: summary.practisedToday },
        { label: t('stats.streakSummary.reminderEnabled'), value: summary.reminderEnabled },
        {
          label: t('stats.streakSummary.reminderWithoutDevice'),
          value: summary.reminderWithoutDevice,
        },
        { label: t('stats.streakSummary.displayDisabled'), value: summary.displayDisabled },
      ];
      return (
        <>
          <p className="text-sm text-muted-foreground mb-4">{t('stats.usersByStreakHelp')}</p>
          <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {streakSummary.map(({ label, value }) => (
              <div key={label} className="rounded-md border border-border px-3 py-2">
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-lg font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {/* A bar click opens the users list filtered to that band. The list
              recounts each streak when it loads, so a member whose midnight
              passed between the two page loads can land in the neighbouring
              band and the list total can differ from the bar by those few
              members. */}
          <StatsChartNav type="streak">
            <BucketBarChart
              data={buckets}
              labels={labels}
              bucketNames={buildStreakBucketNames(t)}
            />
          </StatsChartNav>
        </>
      );
    }
  }
}
