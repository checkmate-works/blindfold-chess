'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { unstable_isUnrecognizedActionError as isUnrecognizedActionError } from 'next/navigation';

import { useRouter } from '@/i18n/routing';
import { useSafeLocale } from '@/i18n/use-safe-locale';
import { countHintedMoves } from '@blindfold-chess/features/puzzle';
import type { Attempt, SolveContext } from '@blindfold-chess/features/puzzle';
import { currentTimeZone } from '@blindfold-chess/features/streak';

import { captureError } from '@/lib/sentry/capture-error';

import { savePuzzleResult } from '../_actions/savePuzzleResult';
import { writePendingPuzzleSave, writePuzzleResult } from '../_lib/puzzle-result-storage';

const AUTO_NAVIGATE_DELAY_MS = 1000;

type FinishSolveArgs = {
  /** Space-separated SAN of the locked solution line, persisted to sessionStorage. */
  solutionLine: string;
  /** Full attempt history including the final winning move. */
  attempts: Attempt[];
  /**
   * Number of player slots in the solved line. The EXP grant takes it less
   * the moves hints played (`countHintedMoves`), so only the moves the
   * player found earn EXP.
   */
  playerMoveCount: number;
  /** Number of times the user peeked at the board during the run. */
  peekCount: number;
  /** The player's own moves in the order they were accepted, as entered. */
  playerMoves: string[];
};

/**
 * Replaces the default post-solve handshake. Receives the solve and the
 * player's moves exactly as they were accepted (the input the matcher took,
 * not the canonical SAN of the solution line), so a caller that re-grades
 * them elsewhere replays what the player actually played.
 */
export type PuzzleSolveHandler = (solve: SolveContext, playerMoves: string[]) => void;

type Options = {
  positionId: string;
  /** Starting FEN of the puzzle, persisted into sessionStorage so the result
   *  page can re-render the position without a fresh DB fetch. */
  fen: string;
  /**
   * When given, a solve calls this instead of the default handshake: no
   * sessionStorage write, no EXP grant, no navigation to /result. Puzzles
   * that are not stored puzzles (the dojo exam) have no result page and earn
   * no EXP, so they take the solve themselves. The double-fire guard and
   * `isSolved` still apply; `isNavigatingToResult` stays `false`.
   */
  onSolve?: PuzzleSolveHandler;
};

type Return = {
  /** `true` once the puzzle has been solved (final correct move accepted). */
  isSolved: boolean;
  /** `true` between solve and the router.push to /result completing — drives
   *  the "Loading..." PageTitle branch. */
  isNavigatingToResult: boolean;
  finishSolve: (args: FinishSolveArgs) => void;
};

/**
 * Owns the post-solve handshake: result-payload sessionStorage write,
 * EXP-grant Server Action call, and the auto-navigate to /result.
 *
 * Extracted from `PuzzleSessionClient` so the side-effect chain (storage +
 * action + setTimeout-driven router.push, plus the `savedRef` double-fire
 * guard) is testable in isolation and the session client can stay focused
 * on solve detection and the playing UI.
 */
export function usePuzzleCompletion({ positionId, fen, onSolve }: Options): Return {
  const router = useRouter();
  const locale = useSafeLocale();
  const [isSolved, setIsSolved] = useState(false);
  const [isNavigatingToResult, setIsNavigatingToResult] = useState(false);
  /**
   * Guards against double-invocation of `finishSolve` (e.g. StrictMode
   * re-mount, fast rerenders). Mirrors the `savedRef` pattern used in
   * position-memory's `SinglePositionSession` and `useChallengeResultSave`,
   * so the EXP-grant Server Action is invoked at most once per solved run.
   */
  const savedRef = useRef(false);
  /**
   * The pending auto-navigate to /result, cancelled on unmount: a player who
   * leaves the puzzle within the delay (a link, Back) must not be pulled to
   * the result page of a puzzle they already left. The save itself is not
   * cancelled, so the EXP grant and the reload-on-unknown-action still run.
   */
  const navigateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (navigateTimerRef.current) clearTimeout(navigateTimerRef.current);
    },
    []
  );

  const finishSolve = useCallback(
    ({ solutionLine, attempts, playerMoveCount, peekCount, playerMoves }: FinishSolveArgs) => {
      if (savedRef.current) return;
      savedRef.current = true;
      setIsSolved(true);

      if (onSolve) {
        onSolve({ solutionLine, attempts, playerMoveCount }, playerMoves);
        return;
      }

      writePuzzleResult(positionId, { attempts, solutionLine, fen, peekCount });
      setIsNavigatingToResult(true);

      const baseUrl = `/practice/puzzle/${positionId}/result`;
      const incorrectAttempts = attempts.filter((a) => !a.isCorrect).length;

      // Fire the EXP grant in parallel with the auto-navigate timer. We capture
      // the resulting `expEventId` in a closure variable so the eventual
      // `router.push` can append `?grant=<id>` if the save resolves before the
      // 1s feedback delay elapses. If it doesn't (slow network, error), the
      // grant is still persisted DB-side — only the result page's EXP display
      // misses out on this navigation, and it is acceptable degradation.
      //
      // One failure is recovered rather than dropped: the page outliving a
      // deploy. Next.js gives every Server Action a new id on each build, so
      // a tab still running the previous build's JavaScript calls an id the
      // new deployment does not know and the action rejects with
      // `UnrecognizedActionError` (HTTP 409) before any of it runs. Vercel's
      // Skew Protection would route the call back to the tab's own
      // deployment, but only for deployments younger than its max age (12
      // hours on this project), so a tab opened the day before still misses.
      // Retrying from this page cannot help — this bundle only knows the old
      // id — so the save is stashed and the result page is loaded with a full
      // document navigation, which brings the new build's JavaScript; the
      // result page then sends the stashed save itself.
      const input = {
        playerMoveCount: playerMoveCount - countHintedMoves(attempts),
        incorrectAttempts,
        peekCount,
      };
      const timeZone = currentTimeZone();
      let expEventId: string | undefined;
      let reloadingForNewDeployment = false;
      void savePuzzleResult(input, timeZone)
        .then((result) => {
          if (result.success && result.expEventId) {
            expEventId = result.expEventId;
          }
        })
        .catch((err) => {
          if (isUnrecognizedActionError(err)) {
            reloadingForNewDeployment = true;
            writePendingPuzzleSave(positionId, { input, timeZone });
            window.location.assign(`/${locale}${baseUrl}`);
            return;
          }
          captureError(err, '[usePuzzleCompletion] savePuzzleResult');
        });

      navigateTimerRef.current = setTimeout(() => {
        navigateTimerRef.current = null;
        if (reloadingForNewDeployment) return;
        const finalUrl = expEventId
          ? `${baseUrl}?grant=${encodeURIComponent(expEventId)}`
          : baseUrl;
        router.push(finalUrl);
      }, AUTO_NAVIGATE_DELAY_MS);
    },
    [positionId, fen, router, locale, onSolve]
  );

  return { isSolved, isNavigatingToResult, finishSolve };
}
