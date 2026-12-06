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
import { STREAK_BUCKETS } from '../_lib/queries/streak-stats';
import { buildRankNames } from '../_lib/rank-names';
import { CountryBarChart } from './CountryBarChart';
import { LevelBarChart } from './LevelBarChart';
import { RankBarChart } from './RankBarChart';
import { SignupMethodChart } from './SignupMethodChart';
import { StatsChartNav } from './StatsChartNav';
import { StreakBarChart } from './StreakBarChart';

type Translator = ServerTranslator;
type AdminClient = ReturnType<typeof createAdminClient>;

/** Anchor ids of the chart sections, in page order. Shared with the jump nav. */
const SECTION_IDS = ['country', 'rank', 'level', 'streak', 'signup-method'] as const;
type SectionId = (typeof SECTION_IDS)[number];

const SECTION_TITLE_KEY: Record<SectionId, string> = {
  country: 'stats.usersByCountry',
  rank: 'stats.usersByRank',
  level: 'stats.usersByLevel',
  streak: 'stats.usersByStreak',
  'signup-method': 'stats.usersBySignupMethod',
};

/**
 * The user statistics charts. Owns the parallel chart-data fetches
 * (country / rank / level / streak / signup method), all sliced from one
 * cached population so the charts agree with each other, and renders each
 * behind a `StatsChartNav` so a bar click cross-filters into the users list
 * (the streak chart excepted; see `StreakBarChart`).
 *
 * The charts stay on one page rather than one route per axis because they are
 * four views of the same population: the admin reads them side by side, and a
 * single `getFilteredPopulation` pass serves all of them. The jump nav at the
 * top is for getting to one chart quickly, not for isolating it.
 */
export async function UserStatsCharts({
  adminClient,
  filters,
  providerNames,
  t,
}: {
  adminClient: AdminClient;
  filters: AdminUserFilters;
  providerNames: ProviderNames;
  t: Translator;
}) {
  const [countryStats, rankStats, levelStats, streakStats, signupMethodStats] = await Promise.all([
    fetchCountryStats(adminClient, filters),
    fetchRankStats(adminClient, filters),
    fetchLevelStats(adminClient, filters),
    fetchStreakStats(adminClient, filters),
    fetchSignupMethodStats(adminClient, filters),
  ]);

  const rankNames = buildRankNames(t);
  const levelNames = buildLevelBucketNames(t);
  const streakNames = Object.fromEntries(
    // Admin.stats.streakBuckets.<bucket>: Admin.stats.streakBuckets.0, Admin.stats.streakBuckets.1, Admin.stats.streakBuckets.2, Admin.stats.streakBuckets.3-6, Admin.stats.streakBuckets.7-13, Admin.stats.streakBuckets.14-29, Admin.stats.streakBuckets.30plus (STREAK_BUCKETS)
    STREAK_BUCKETS.map((bucket) => [bucket, t(`stats.streakBuckets.${bucket}`)])
  );
  const { summary } = streakStats;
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
  const sectionTitle = (id: SectionId) => t(SECTION_TITLE_KEY[id]);

  return (
    <div className="space-y-6">
      <nav aria-label={t('stats.jumpTo')} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t('stats.jumpTo')}</span>
        {SECTION_IDS.map((id) => (
          <a
            key={id}
            href={`#${id}`}
            className="rounded-full border border-border bg-muted px-3 py-1 text-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
          >
            {sectionTitle(id)}
          </a>
        ))}
      </nav>

      <section id="country" className="bg-card border border-border rounded-lg p-6 scroll-mt-6">
        <h2 className="text-lg font-semibold mb-4">{sectionTitle('country')}</h2>
        <StatsChartNav type="country">
          <CountryBarChart
            data={countryStats}
            labels={{
              noData: t('stats.noData'),
              users: t('stats.users'),
              unknown: t('stats.unknownCountry'),
            }}
          />
        </StatsChartNav>
      </section>

      <section id="rank" className="bg-card border border-border rounded-lg p-6 scroll-mt-6">
        <h2 className="text-lg font-semibold mb-4">{sectionTitle('rank')}</h2>
        <StatsChartNav type="rank">
          <RankBarChart
            data={rankStats}
            labels={{
              noData: t('stats.noData'),
              users: t('stats.users'),
            }}
            rankNames={rankNames}
          />
        </StatsChartNav>
      </section>

      <section id="level" className="bg-card border border-border rounded-lg p-6 scroll-mt-6">
        <h2 className="text-lg font-semibold mb-1">{sectionTitle('level')}</h2>
        <p className="text-sm text-muted-foreground mb-4">{t('stats.usersByLevelHelp')}</p>
        <StatsChartNav type="level">
          <LevelBarChart
            data={levelStats}
            labels={{
              noData: t('stats.noData'),
              users: t('stats.users'),
            }}
            bucketNames={levelNames}
          />
        </StatsChartNav>
      </section>

      <section id="streak" className="bg-card border border-border rounded-lg p-6 scroll-mt-6">
        <h2 className="text-lg font-semibold mb-1">{sectionTitle('streak')}</h2>
        <p className="text-sm text-muted-foreground mb-4">{t('stats.usersByStreakHelp')}</p>
        <dl className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {streakSummary.map(({ label, value }) => (
            <div key={label} className="rounded-md border border-border px-3 py-2">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-lg font-semibold tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        <StreakBarChart
          data={streakStats.buckets}
          labels={{
            noData: t('stats.noData'),
            users: t('stats.users'),
          }}
          bucketNames={streakNames}
        />
      </section>

      <section
        id="signup-method"
        className="bg-card border border-border rounded-lg p-6 scroll-mt-6"
      >
        <h2 className="text-lg font-semibold mb-4">{sectionTitle('signup-method')}</h2>
        <StatsChartNav type="provider">
          <SignupMethodChart
            data={signupMethodStats}
            labels={{
              noData: t('stats.noData'),
              users: t('stats.users'),
            }}
            methodNames={providerNames}
          />
        </StatsChartNav>
      </section>
    </div>
  );
}
