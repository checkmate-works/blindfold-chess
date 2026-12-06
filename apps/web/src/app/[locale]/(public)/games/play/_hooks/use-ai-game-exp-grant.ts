'use client';

import { useEffect, useRef, useState } from 'react';

import type { ExpInfo } from '@blindfold-chess/features/exp';
import { computeGameStats } from '@blindfold-chess/features/game-record';
import { currentTimeZone } from '@blindfold-chess/features/streak';

import type { GrantedRank } from '@/lib/db/data/ranks';
import type { EngineConfig } from '@/lib/engines';
import type { FinishedGameEvidence } from '@/lib/games/guest-promotion';
import { buildRankEvidence } from '@/lib/games/rank-evidence';
import { captureError } from '@/lib/sentry/capture-error';

import { saveGameResult } from '../result/_actions/save-game-result';

type Params = {
  /** Review mode (`?finished=1`): never grants — the game was played earlier. */
  isFinishedView: boolean;
  /** Whether the loaded game has reached a terminal result. */
  isFinished: boolean;
  gameId: string | undefined;
  /** Whether the viewer is signed in — guests trigger no grant. */
  isAuthenticated: boolean;
  /**
   * The finished game: its result, the per-move aid counts the Exp is scaled
   * by, and what a win needs to show for the 1kyu / 1dan game requirements.
   */
  evidence: FinishedGameEvidence;
  engineConfig: EngineConfig;
};

type Result = {
  /** Ranks the report granted; empty until it lands, and for most games. */
  grantedRanks: GrantedRank[];
  /**
   * The Exp the report granted, with the level it leaves the player at; null
   * until it lands, and when it granted none (a failed report included).
   */
  expInfo: ExpInfo | null;
};

const NOTHING_GRANTED: Result = { grantedRanks: [], expInfo: null };

/**
 * Report a game's result once when it ends in live play, independent of
 * navigation, and return what that report granted: ranks and Exp.
 *
 * The game-finished modal makes visiting the result screen optional, so the
 * report cannot live only there (see the result screen's
 * {@link useGameExpGrant}). Fires at most once (`grantedRef`) and only for a
 * terminal result with at least one player move, by a signed-in player,
 * outside review mode. `saveGameResult` is idempotent on (source, gameId), so
 * the result screen's own report stays safe.
 *
 * A win carries its rank evidence: the server grades it against the 1kyu and
 * 1dan game requirements and grants the rank in the same call, so the finish
 * modal can announce the promotion while the player is still looking at the
 * board. The Exp it grants is shown the same way, in the finish modal and
 * under the finished board; reopening the game later (`?finished=1`) shows
 * the server-resolved value instead, since this report does not run there.
 *
 * Best-effort: a failed report never breaks the finished screen; the player
 * just sees no announcement and no Exp.
 */
export function useAiGameExpGrant({
  isFinishedView,
  isFinished,
  gameId,
  isAuthenticated,
  evidence,
  engineConfig,
}: Params): Result {
  const grantedRef = useRef(false);
  const [granted, setGranted] = useState<Result>(NOTHING_GRANTED);

  useEffect(() => {
    if (grantedRef.current) return;
    const { result } = evidence;
    if (isFinishedView || !isFinished || !gameId || !isAuthenticated || !result) return;
    const stats = computeGameStats([...(evidence.operationLogs ?? [])]);
    if (stats.totalMoves <= 0) return;
    grantedRef.current = true;
    const rankEvidence = buildRankEvidence(evidence);
    saveGameResult(
      {
        gameId,
        result,
        engine: engineConfig,
        playerMoveCount: stats.totalMoves,
        aidedMoveCount: stats.aidedMoves,
        ...(rankEvidence ? { rankEvidence } : {}),
      },
      currentTimeZone()
    )
      .then((res) => {
        if (!res.success) return;
        const ranks = res.grantedRanks ?? [];
        const exp = res.exp ?? null;
        if (ranks.length > 0 || exp) {
          setGranted({ grantedRanks: ranks, expInfo: exp });
        }
      })
      .catch((error: unknown) => {
        // Best-effort: a failed grant must never break the finished screen, but
        // it is still reported so a systemic grant failure does not go unseen.
        captureError(error, '[useAiGameExpGrant] saveGameResult');
      });
  }, [isFinishedView, isFinished, gameId, isAuthenticated, evidence, engineConfig]);

  return granted;
}
