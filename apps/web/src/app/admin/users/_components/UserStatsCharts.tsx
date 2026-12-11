import Link from 'next/link';

import type { ServerTranslator } from '@/i18n/translator';

import type { createAdminClient } from '@/lib/supabase/admin';

import type { AdminUserFilters } from '../_lib/filters';
import { buildLevelBucketNames } from '../_lib/level-names';
import type { ProviderNames } from '../_lib/provider-filter';
import {
  fetchCountryStats,
  fetchLevelStats,
  fetchRankStats,
  fetchSignupMethodStats,
  fetchStreakStats,
} from '../_lib/queries';
import { buildRankNames } from '../_lib/rank-names';
import { STATS_CHART_IDS, type StatsChartId, buildUserStatsHref } from '../_lib/stats-charts';
import { buildStreakBucketNames } from '../_lib/streak-names';
import { BucketBarChart } from './BucketBarChart';
import { CountryBarChart } from './CountryBarChart';
import { RankBarChart } from './RankBarChart';
import { SignupMethodChart } from './SignupMethodChart';
import { StatsChartNav } from './StatsChartNav';

type Translator = ServerTranslator;
type AdminClient = ReturnType<typeof createAdminClient>;

const CHART_TITLE_KEY: Record<StatsChartId, string> = {
  country: 'stats.usersByCountry',
  rank: 'stats.usersByRank',
  level: 'stats.usersByLevel',
  streak: 'stats.usersByStreak',
  'signup-method': 'stats.usersBySignupMethod',
};

const CHART_TAB_KEY: Record<StatsChartId, string> = {
  country: 'stats.tabs.country',
  rank: 'stats.tabs.rank',
  level: 'stats.tabs.level',
  streak: 'stats.tabs.streak',
  'signup-method': 'stats.tabs.signupMethod',
};

/**
 * The user statistics charts, one per tab. The tab is a link (`?chart=`), so
 * only the chosen chart's data is fetched and rendered, a chart can be linked
 * to, and Back returns to the previous one. The population filters ride along
 * in every tab link. Every chart is sliced from the same cached
 * `getFilteredPopulation` pass, so the counts agree across tabs, and each sits
 * behind a `StatsChartNav` so a bar click cross-filters into the users list.
 *
 * Tabs replaced a single page of all five charts with a jump nav: the page had
 * grown too long to scan, and the admin reads one distribution at a time.
 */
export async function UserStatsCharts({
  adminClient,
  chart,
  filters,
  providerNames,
  t,
}: {
  adminClient: AdminClient;
  chart: StatsChartId;
  filters: AdminUserFilters;
  providerNames: ProviderNames;
  t: Translator;
}) {
  return (
    <div className="space-y-6">
      <nav aria-label={t('stats.chartTabs')} className="overflow-x-auto border-b border-border">
        <ul className="flex gap-1 text-sm">
          {STATS_CHART_IDS.map((id) => {
            const selected = id === chart;
            return (
              <li key={id}>
                <Link
                  href={buildUserStatsHref(id, filters)}
                  aria-current={selected ? 'page' : undefined}
                  className={
                    selected
                      ? '-mb-px block whitespace-nowrap border-b-2 border-primary px-4 py-2 font-medium text-foreground'
                      : '-mb-px block whitespace-nowrap border-b-2 border-transparent px-4 py-2 text-muted-foreground transition-colors hover:border-border hover:text-foreground'
                  }
                >
                  {/* Admin.stats.tabs.country, Admin.stats.tabs.rank, Admin.stats.tabs.level, Admin.stats.tabs.streak, Admin.stats.tabs.signupMethod (CHART_TAB_KEY) */}
                  {t(CHART_TAB_KEY[id])}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <section className="bg-card border border-border rounded-lg p-6">
        {/* Admin.stats.usersByCountry, Admin.stats.usersByRank, Admin.stats.usersByLevel, Admin.stats.usersByStreak, Admin.stats.usersBySignupMethod (CHART_TITLE_KEY) */}
        <h2 className="text-lg font-semibold mb-1">{t(CHART_TITLE_KEY[chart])}</h2>
        <ChartPanel
          adminClient={adminClient}
          chart={chart}
          filters={filters}
          providerNames={providerNames}
          t={t}
        />
      </section>
    </div>
  );
}

/** The chosen chart's help text (if any), data fetch and chart. */
async function ChartPanel({
  adminClient,
  chart,
  filters,
  providerNames,
  t,
}: {
  adminClient: AdminClient;
  chart: StatsChartId;
  filters: AdminUserFilters;
  providerNames: ProviderNames;
  t: Translator;
}) {
  const labels = { noData: t('stats.noData'), users: t('stats.users') };

  switch (chart) {
    case 'country': {
      const data = await fetchCountryStats(adminClient, filters);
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
      const data = await fetchRankStats(adminClient, filters);
      return (
        <div className="mt-4">
          <StatsChartNav type="rank">
            <RankBarChart data={data} labels={labels} rankNames={buildRankNames(t)} />
          </StatsChartNav>
        </div>
      );
    }
    case 'level': {
      const data = await fetchLevelStats(adminClient, filters);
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
      const { summary, buckets } = await fetchStreakStats(adminClient, filters);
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
    case 'signup-method': {
      const data = await fetchSignupMethodStats(adminClient, filters);
      return (
        <div className="mt-4">
          <StatsChartNav type="provider">
            <SignupMethodChart data={data} labels={labels} methodNames={providerNames} />
          </StatsChartNav>
        </div>
      );
    }
  }
}
