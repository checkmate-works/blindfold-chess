import { getTranslations } from 'next-intl/server';

import { FilterChipLinks } from '@/app/_components/FilterChipLinks';

import type { LeaderboardPeriod } from '../_lib/types';
import { VALID_PERIODS } from '../_lib/types';

type Props = {
  currentPeriod: LeaderboardPeriod;
  hrefs: Record<LeaderboardPeriod, string>;
  locale: string;
};

/**
 * The period switcher: a row of {@link FilterChipLinks}, drawn like the
 * mobile app's period chips. Each chip links to the page with that period,
 * so navigation works without JS and the page stays SSR-friendly. This is
 * an async server component so it can await `getTranslations` directly.
 *
 * This is the ONLY period switcher — a discreet client `<select>` variant
 * (`PeriodSelector`) used to exist for the detail pages and was removed on
 * purpose, not for looks: on iOS the native picker's `change` event carries
 * no page-level user activation, so the `history.pushState` Next.js later
 * issues for the `router.push` is classed as a JS "dummy" entry by WebKit's
 * swipe-back hardening (WebKit bug 248303, iOS 16 regression), and the
 * swipe-back gesture then skips or silently ignores the entry. Real `<a>`
 * taps keep their activation. Do not resurrect a select-driven
 * `router.push` period switcher while that WebKit behaviour is in the
 * field.
 */
export async function PeriodTabs({ currentPeriod, hrefs, locale }: Props) {
  const t = await getTranslations({ locale, namespace: 'leaderboard' });

  return (
    <FilterChipLinks
      ariaLabel={t('periodLabel')}
      chips={VALID_PERIODS.map((p) => ({
        href: hrefs[p],
        // leaderboard.period.<LeaderboardPeriod>: leaderboard.period.all-time, leaderboard.period.weekly, leaderboard.period.monthly (VALID_PERIODS)
        label: t(`period.${p}`),
        on: currentPeriod === p,
      }))}
    />
  );
}
