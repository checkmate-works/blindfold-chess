'use client';

import { useId } from 'react';

import { Link } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { GAME_RANK_GOALS } from '@blindfold-chess/features/dojo-journey';
import { HiChevronRight } from 'react-icons/hi2';

import { BeltBadge } from '@/app/[locale]/(public)/dojo/_components/BeltBadge';
import { getCurrentUserAchievedRankSlugs } from '@/app/[locale]/(public)/dojo/ranks/_actions/getCurrentUserAchievedRankSlugs';
import { useViewerRead } from '@/app/[locale]/_hooks/use-viewer-read';
import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

/**
 * The ranks a win against the AI earns, one card each with its belt, its name
 * and what the win needs, linking to the rank's page. The app's play tab has
 * the same two under its list (`GameRankGoals`).
 *
 * It goes after the list, not over it: the controls above a list (the tabs,
 * the order) act on the list, and a rank among them reads as one more of
 * them. Shown to everyone, whatever rank they hold, as in the app; a rank the
 * viewer holds carries an "Achieved" pill beside its name. As on the dojo, a
 * rank counts as held when a higher one is. The page is static, so the pill
 * arrives after hydration, and a guest or a failed read draws none.
 */
export function GameRankGoals({ locale }: { locale: Locale }) {
  const t = useTranslations('home.gameList');
  const tRanks = useTranslations('ranks');
  const headingId = useId();
  const achieved = useViewerRead(getCurrentUserAchievedRankSlugs);

  return (
    <section aria-labelledby={headingId} className="mt-8">
      <h2 id={headingId} className="mb-3 text-base font-bold text-foreground">
        {t('rankGoals')}
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2">
        {GAME_RANK_GOALS.map(({ rank, requirement }) => (
          <li key={rank}>
            <Link
              href={`/dojo/ranks/${rank}`}
              locale={locale}
              className={`flex h-full items-center gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:bg-secondary ${FOCUS_RING_CLASSES}`}
            >
              <BeltBadge slug={rank} />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="text-sm font-semibold text-foreground">
                    {/* ranks.rankNames.1kyu, ranks.rankNames.1dan */}
                    {tRanks(`rankNames.${rank}`)}
                  </span>
                  {achieved?.includes(rank) && (
                    <span className="rounded-full bg-success-soft px-2 text-xs font-semibold text-success-soft-foreground">
                      {tRanks('detail.achieved')}
                    </span>
                  )}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {requirement.type === 'game_publish_win'
                    ? tRanks('gamePublishWin')
                    : tRanks('gamePublishWinHiddenBoard')}
                </span>
              </span>
              <HiChevronRight
                className="size-5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
