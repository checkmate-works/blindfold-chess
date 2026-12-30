'use client';

import { useMemo } from 'react';

import { Link } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { bestGameToPublish } from '@blindfold-chess/features/dojo-journey';

import {
  type GuestPromotionQualification,
  classifyGuestPromotionQualification,
} from '@/lib/games/guest-promotion';
import type { Game } from '@/lib/games/saved-game-types';
import { getSharedGame } from '@/lib/games/shared-game-store';

import { usePromotionTarget } from '@/app/[locale]/(public)/games/_hooks/use-promotion-target';
import { TEXT_LINK_CLASSES } from '@/app/[locale]/_lib/link-classes';
import type { Locale } from '@/app/[locale]/_lib/types';

import { useGameList } from '../../(home)/_hooks/use-game-list';

type Props = {
  locale: Locale;
  /** Extra classes on the banner root (e.g. page-specific margins). Applied
   *  only when the banner actually renders — a hidden banner leaves no DOM. */
  className?: string;
};

/** The rank requirement `game` would meet were it published now, or null. */
function publishQualificationOf(game: Game): GuestPromotionQualification | null {
  if (game.status === 'in_progress' || getSharedGame(game.id) !== null) return null;
  return classifyGuestPromotionQualification({
    result: game.status,
    playSettings: game.gamePreferences,
    changeLog: game.preferenceChangeLog,
    operationLogs: game.operationLogs,
    operationTotals: game.operationTotals,
    moveCount: game.moves.length,
    startingFen: game.startingFen,
    setupPlies: game.setupPlies,
  });
}

/**
 * The catch-all for wins that never counted toward a rank, shown on /games
 * and /dojo. A signed-in player's win is graded from its result report the
 * moment it ends, but some qualifying games were never reported with that
 * evidence: ones played as a guest before signing up (the sign-up CTA
 * deliberately carries no post-registration hand-off), and ones won before
 * reports carried it. Publishing still grades a game, and ranks grant
 * independently, so publishing one promotes the player on the spot; this
 * banner surfaces the best such game with a CTA to its publish form. The
 * copy offers that as a way to count the game, not as the way ranks are
 * earned.
 *
 * The promise is validated per-user, not just per-game: the best game's
 * qualification is routed through `usePromotionTarget`, so a player who
 * already holds the rank is never promised it again — which also hides the
 * banner for a win that was graded from its report, since that granted the
 * rank. The wording downgrades to 1kyu for dan holders and the banner hides
 * entirely when nothing would be granted. That hook is itself auth-gated (skips the
 * round-trip and stays null for guests and provisional users), so this
 * component needs no auth check of its own.
 *
 * Renders nothing when there is nothing to say — pages can mount it
 * unconditionally.
 */
export function PublishNudgeBanner({ locale, className }: Props) {
  const t = useTranslations('home.gameList');
  const { games, isLoading } = useGameList('lastPlayed', 'desc');

  const publishNudge = useMemo(() => bestGameToPublish(games, publishQualificationOf), [games]);

  const nudgeRank = usePromotionTarget(publishNudge?.qualification ?? null);

  if (isLoading || publishNudge === null || nudgeRank === null) return null;

  return (
    <div
      className={[
        'rounded-lg bg-amber-50 p-3 text-sm text-foreground/80 dark:bg-amber-950/20',
        className,
      ]
        .filter(Boolean)
        .join(' ')}
    >
      <p>{nudgeRank === '1dan' ? t('publishNudge.body1dan') : t('publishNudge.body1kyu')}</p>
      <div className="mt-1 flex justify-center">
        <Link
          href={`/games/shared/new?gameId=${publishNudge.gameId}`}
          locale={locale}
          className={`font-medium ${TEXT_LINK_CLASSES}`}
        >
          {t('publishNudge.cta')}
        </Link>
      </div>
    </div>
  );
}
