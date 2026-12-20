import { Suspense } from 'react';

import { getTranslations } from 'next-intl/server';

import { getOptionalUser } from '@/lib/auth';

import { Divider, PagePanel, Skeleton } from '@/app/[locale]/_components';
import type { BreadcrumbItem } from '@/app/[locale]/_components/Breadcrumb';
import { Breadcrumb } from '@/app/[locale]/_components/Breadcrumb';
import { SectionTitle } from '@/app/[locale]/_components/SectionTitle';
import type { Locale } from '@/app/[locale]/_lib/types';

import {
  ALL_LEADERBOARD_ENTRIES,
  type LeaderboardPeriod,
  type ModuleFilterValue,
  VALID_MODULE_FILTERS,
} from '../_lib/types';
import { ChipsSkeleton } from './ChipsSkeleton';
import { LeaderboardTabs } from './LeaderboardTabs';
import { LeaderboardListSkeleton, LeaderboardTopContent } from './LeaderboardTopContent';
import { type CurrentSlug, ModuleFilter } from './ModuleFilter';
import { PeriodTabs } from './PeriodTabs';
import { SignUpBanner } from './SignUpBanner';
import { TabsSkeleton } from './TabsSkeleton';

/** How many boards the list shows under `moduleFilter`. */
function boardCount(moduleFilter: ModuleFilterValue): number {
  return moduleFilter === 'all'
    ? ALL_LEADERBOARD_ENTRIES.length
    : ALL_LEADERBOARD_ENTRIES.filter((entry) => entry.module === moduleFilter).length;
}

/**
 * The score leaderboard page body, shared by `/leaderboard/score/[period]` and
 * its per-module hub `/leaderboard/score/[period]/[module-slug]`.
 *
 * The two routes rendered the identical component stack — section title, sign-up
 * banner, category tabs, period tabs, module filter, suspended list of boards, ad
 * slot, breadcrumb — and differed only in the five values below. The copy had
 * also dropped every explanatory comment from the original along the way.
 */
type Props = {
  locale: Locale;
  period: LeaderboardPeriod;
  /** Which module's boards to list; `'all'` on the unfiltered page. */
  moduleFilter: ModuleFilterValue;
  /** Slug the module filter highlights — `'all'` or the current module's. */
  currentSlug: CurrentSlug;
  /** Appended to each period tab's href; the module hub keeps its module. */
  periodHrefSuffix?: string;
  breadcrumbItems: BreadcrumbItem[];
};

export async function ScoreLeaderboardView({
  locale,
  period,
  moduleFilter,
  currentSlug,
  periodHrefSuffix = '',
  breadcrumbItems,
}: Props) {
  const t = await getTranslations({ locale, namespace: 'leaderboard' });
  // `getOptionalUser` is React-`cache()`d in @/lib/auth, so this call dedups
  // with the one the parent `layout.tsx` already made — no double round-trip.
  const user = await getOptionalUser();

  return (
    <PagePanel>
      <SectionTitle>{t('scoreLeaderboardSection')}</SectionTitle>

      {!user && <SignUpBanner locale={locale} />}

      <LeaderboardTabs activeTab="score" locale={locale} period={period} />

      <PeriodTabs
        currentPeriod={period}
        locale={locale}
        hrefs={{
          'all-time': `/${locale}/leaderboard/score/all-time${periodHrefSuffix}`,
          weekly: `/${locale}/leaderboard/score/weekly${periodHrefSuffix}`,
          monthly: `/${locale}/leaderboard/score/monthly${periodHrefSuffix}`,
        }}
      />

      <ModuleFilter currentSlug={currentSlug} period={period} locale={locale} />

      <Suspense
        key={`${period}:${moduleFilter}`}
        fallback={<LeaderboardListSkeleton count={boardCount(moduleFilter)} />}
      >
        <LeaderboardTopContent locale={locale} period={period} moduleFilter={moduleFilter} />
      </Suspense>

      {/* Mirror `PageLayout`'s trailing block — see PageLayout.tsx. */}
      <div className="!mt-4 space-y-4">
        <Divider />
        <Breadcrumb items={breadcrumbItems} locale={locale} density="compact" />
      </div>
    </PagePanel>
  );
}

/**
 * Mirrors {@link ScoreLeaderboardView}'s resolved DOM topology exactly
 * (SectionTitle → SignUpBanner placeholder → Score/Exp tabs → Period tabs →
 * Module filter → list of boards) so there is no layout shift when the real
 * content resolves. Only the list's row count varies between the two routes at
 * render time, not the topology, so one skeleton serves both.
 *
 * Both pages keep this inline in their own JSX rather than as a segment-level
 * `loading.tsx` — see the comment on the page components for why.
 */
export function ScoreLeaderboardSkeleton() {
  return (
    <PagePanel>
      <Skeleton className="h-8 w-56 rounded" />

      {/*
        SignUpBanner fallback — fixed height matching SignUpBannerUI's
        resolved box, in neutral skeleton colours rather than the banner's
        primary tint (a blue outline amid grey placeholders reads as loaded
        content). Auto-hidden for authenticated users via the layout's
        scoped inline style rule (`leaderboard/layout.tsx`).
      */}
      <div
        data-banner-placeholder
        className="h-24 rounded-lg border border-border bg-card sm:h-20"
      />

      {/* LeaderboardTabs (2 buttons) */}
      <TabsSkeleton segments={2} />

      {/* PeriodTabs (3 chips) */}
      <ChipsSkeleton chips={3} />

      {/* ModuleFilter (all + one chip per practice, scrolling sideways) */}
      <ChipsSkeleton chips={VALID_MODULE_FILTERS.length} />

      {/* The list of boards, every board's row */}
      <LeaderboardListSkeleton count={ALL_LEADERBOARD_ENTRIES.length} />
    </PagePanel>
  );
}
