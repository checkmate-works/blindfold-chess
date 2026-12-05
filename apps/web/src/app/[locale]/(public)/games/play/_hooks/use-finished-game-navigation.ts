'use client';

import { useCallback, useEffect } from 'react';

import { useRouter } from 'next/navigation';

import type { Side } from '@blindfold-chess/types';

import type { PerGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';
import type { Locale } from '@/app/[locale]/_lib/types';

import { buildPlayAgainPath, buildRecallPath, buildRepertoireCheckPath } from '../_lib';
import { useSharedGameLink } from './use-shared-game-link';

type RecallArgs = Parameters<typeof buildRecallPath>[0];

type Params = {
  locale: Locale;
  /** Review mode (`?finished=1`): skip prefetching the result route. */
  isFinishedView: boolean;
  gameId: string | undefined;
  // Recall path inputs (types derived from buildRecallPath).
  formattedPgn: RecallArgs['formattedPgn'];
  playerSide: Side;
  moves: RecallArgs['moves'];
  engineConfig: RecallArgs['engineConfig'];
  startingFen: RecallArgs['startingFen'];
  /** How many leading moves were pre-played at setup (see `Game.setupPlies`). */
  setupPlies: number | undefined;
  /** The per-game settings the game started with, for "Play again". */
  initialPerGamePrefs: PerGamePreferences | undefined;
};

type Result = {
  /** Navigate to the result page for the current game. */
  handleViewResult: () => void;
  /**
   * Navigate to Recall — open to everyone, no sign-up required. The optional
   * `returnTo` (a same-origin path, typically the play screen's current URL)
   * makes the recall summary's back link return there instead of to the
   * result screen — the mid-game entry passes it; the finished-game modal
   * calls with no argument. Call through an explicit closure, never as a raw
   * event handler (a MouseEvent would arrive as `returnTo`).
   */
  openRecall: (returnTo?: string) => void;
  /** Navigate to the Kata check — compare the opening against registered 型. */
  openRepertoireCheck: () => void;
  /** Open the new-game setup prefilled with this game's setup (see `buildPlayAgainPath`). */
  playAgain: () => void;
  /** Publish this game (or open it if already published from this browser). */
  handleShare: () => void;
  /** Whether this game was already published from this browser. */
  isShared: boolean;
};

/**
 * The finished-game navigation hub for the play screen: it prefetches the
 * result route and exposes the actions the game-finished modal wires to —
 * "view result", Recall, Kata, Share, and Play again.
 */
export function useFinishedGameNavigation({
  locale,
  isFinishedView,
  gameId,
  formattedPgn,
  playerSide,
  moves,
  engineConfig,
  startingFen,
  setupPlies,
  initialPerGamePrefs,
}: Params): Result {
  const router = useRouter();

  // Warm the result route ahead of the on-finish redirect. That redirect is a
  // programmatic (non-prefetched) navigation to a dynamic route, so without
  // this its `loading.tsx` shell — the result skeleton — only paints after a
  // server round-trip, leaving a blank gap. Prefetch keys on the pathname; the
  // `?gameId` query is irrelevant to the prefetched shell. Skipped in review
  // mode, which never redirects.
  useEffect(() => {
    if (isFinishedView) return;
    router.prefetch(`/${locale}/games/play/result`);
  }, [isFinishedView, locale, router]);

  // NOTE: game end no longer auto-redirects. `PlayClient` shows the
  // game-finished modal (Result / Game Review / Kata) over the finished board;
  // `handleViewResult` / `openRecall` below are the modal's actions. The
  // result route is still prefetched above so the Result card navigates
  // instantly.

  // Share routing (open the published game vs. the publish form) plus the
  // published-game id when this game was already shared from this browser —
  // shared with the result page (ResultClient) via useSharedGameLink.
  const { handleShare, isShared, sharedPublishedId } = useSharedGameLink({ locale, gameId });

  const handleViewResult = useCallback(() => {
    if (!gameId) return;
    // A published game's canonical review is the shared page (real comments /
    // chunks / likes), so go straight there instead of the local result screen
    // — which would only redirect there anyway (see ResultClient), flashing its
    // skeleton on the way. Unpublished games open the result screen as before.
    router.push(
      sharedPublishedId
        ? `/${locale}/games/shared/${sharedPublishedId}`
        : `/${locale}/games/play/result?gameId=${gameId}`
    );
  }, [router, locale, gameId, sharedPublishedId]);

  const openRecall = useCallback(
    (returnTo?: string) => {
      if (!gameId) return;
      router.push(
        buildRecallPath({
          locale,
          formattedPgn,
          playerColor: playerSide,
          moves,
          engineConfig,
          gameId,
          startingFen,
          returnTo,
        })
      );
    },
    [router, locale, formattedPgn, playerSide, moves, engineConfig, gameId, startingFen]
  );

  const openRepertoireCheck = useCallback(() => {
    if (!gameId) return;
    router.push(
      buildRepertoireCheckPath({
        locale,
        moves,
        playerColor: playerSide,
        gameId,
        startingFen,
      })
    );
  }, [router, locale, moves, playerSide, gameId, startingFen]);

  const playAgain = useCallback(() => {
    router.push(
      buildPlayAgainPath({
        locale,
        playerSide,
        engineConfig,
        playSettings: initialPerGamePrefs,
        startingFen,
        setupMoves: moves.slice(0, setupPlies ?? 0),
      })
    );
  }, [
    router,
    locale,
    playerSide,
    engineConfig,
    initialPerGamePrefs,
    startingFen,
    moves,
    setupPlies,
  ]);

  return {
    handleViewResult,
    openRecall,
    openRepertoireCheck,
    playAgain,
    handleShare,
    isShared,
  };
}
