import { getTranslations } from 'next-intl/server';

import { FilterChipLinks } from '@/app/_components/FilterChipLinks';

import type { LeaderboardModuleSlug, LeaderboardPeriod, ModuleFilterValue } from '../_lib/types';
import { MODULE_TO_SLUG, VALID_MODULE_FILTERS } from '../_lib/types';

export type CurrentSlug = LeaderboardModuleSlug | 'all';

type Props = {
  currentSlug: CurrentSlug;
  period: LeaderboardPeriod;
  locale: string;
};

/**
 * The practice filter of the leaderboard list: "All" and one chip per
 * practice, drawn as {@link FilterChipLinks} like the mobile app's chips.
 * Each chip links to the path segment of its practice
 * (`/leaderboard/score/[period]/[module-slug]`), so every filter state has a
 * stable canonical URL.
 *
 * An async server component so it can await `getTranslations` directly.
 * Import it by its file path (not via the `_components` barrel) so that
 * server-only API stays out of client bundles.
 */
export async function ModuleFilter({ currentSlug, period, locale }: Props) {
  const t = await getTranslations({ locale, namespace: 'leaderboard' });

  function buildHref(value: ModuleFilterValue): string {
    if (value === 'all') {
      return `/${locale}/leaderboard/score/${period}`;
    }
    return `/${locale}/leaderboard/score/${period}/${MODULE_TO_SLUG[value]}`;
  }

  function isActive(value: ModuleFilterValue): boolean {
    if (value === 'all') return currentSlug === 'all';
    return MODULE_TO_SLUG[value] === currentSlug;
  }

  return (
    <FilterChipLinks
      ariaLabel={t('moduleFilterLabel')}
      chips={VALID_MODULE_FILTERS.map((m) => ({
        href: buildHref(m),
        // leaderboard.moduleFilter.<ModuleFilterValue>: leaderboard.moduleFilter.all, leaderboard.moduleFilter.coordinate_quiz, leaderboard.moduleFilter.legal_moves, leaderboard.moduleFilter.square_colors, leaderboard.moduleFilter.diagonal_quiz, leaderboard.moduleFilter.board_symmetry, leaderboard.moduleFilter.route_planner (VALID_MODULE_FILTERS)
        label: t(`moduleFilter.${m}`),
        on: isActive(m),
      }))}
    />
  );
}
