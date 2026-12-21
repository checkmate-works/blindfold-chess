'use client';

import type { ReactNode } from 'react';

import type { Square } from '@blindfold-chess/types';

import { OrientationIndicator } from '@/app/[locale]/(public)/practice/(challenge)/_components/OrientationIndicator';
import { ChallengeCountdownOverlay } from '@/app/[locale]/(public)/practice/(challenge)/_components/session/ChallengeCountdownOverlay';

import type { CoordinateQuestion } from '../_lib/types';
import { CoordinateQuizBoard } from './CoordinateQuizBoard';

type Props = {
  currentQuestion: CoordinateQuestion | null;
  onSquareClick: (square: Square) => void;
  lastClickedSquare: Square | null;
  showFeedback: boolean;
  isCorrect: boolean;
  countdown: number | null;
  isObscured?: boolean;
  /**
   * Optional overlay (e.g. the challenge pause screen) rendered inside the
   * board-scoped container so it aligns to the board rectangle only — not the
   * orientation indicator above it. Should self-position (typically a
   * `BoardOverlay`, which is `absolute inset-0`).
   */
  boardOverlay?: ReactNode;
  /**
   * Training only: the starting position's pieces as a faint backdrop (see
   * `CoordinateQuizBoard`). The challenge leaves it out, which keeps its
   * board empty.
   */
  showStartingPosition?: boolean;
};

/**
 * Shared game board section for coordinate quiz (training & challenge).
 * Renders orientation indicator, board, target square overlay, and countdown overlay.
 *
 * During the countdown the side to move and the target square are not
 * rendered (the indicator's row keeps its height) and the count stands over
 * the board, which carries no coordinates and so tells nothing by itself.
 * `isObscured` (pause) blurs the indicator and the board instead, since there
 * the question is already on screen. Neither blur transitions: the curtains
 * mount and unmount in one frame, and a blur easing out after them reads as
 * the board settling into place.
 */
export function CoordinateQuizGameBoard({
  currentQuestion,
  onSquareClick,
  lastClickedSquare,
  showFeedback,
  isCorrect,
  countdown,
  isObscured = false,
  boardOverlay,
  showStartingPosition = false,
}: Props) {
  return (
    <>
      {/* Orientation indicator */}
      <div
        className={`mb-4 flex items-center justify-center gap-2 min-h-5 ${isObscured ? 'blur-md opacity-50' : ''}`}
      >
        {countdown === null && <OrientationIndicator orientation={currentQuestion?.orientation} />}
      </div>

      <div className="relative overflow-hidden rounded-none sm:rounded-lg">
        <ChallengeCountdownOverlay countdown={countdown} rounded="rounded-none sm:rounded-lg" />

        {/* Board-scoped overlay slot (e.g. challenge pause screen) */}
        {boardOverlay}

        <div className={isObscured ? 'blur-sm' : ''}>
          <CoordinateQuizBoard
            orientation={currentQuestion?.orientation || 'white'}
            onSquareClick={onSquareClick}
            showStartingPosition={showStartingPosition}
            highlightedSquares={
              countdown === null && showFeedback && currentQuestion
                ? {
                    ...(lastClickedSquare
                      ? { [lastClickedSquare]: isCorrect ? 'correct' : 'incorrect' }
                      : {}),
                    ...(currentQuestion
                      ? { [currentQuestion.targetSquare]: 'target' as const }
                      : {}),
                  }
                : {}
            }
          />

          {/* Target Square Overlay, after the board in the DOM so it paints
              over the starting-position pieces. Kept off during feedback, which in a
              server-run challenge also covers the wait for the next question,
              so an answered coordinate never reappears as a new prompt. */}
          {currentQuestion && !showFeedback && countdown === null && (
            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
              <span className="text-6xl font-black text-white drop-shadow-[0_2px_4px_rgba(0,0,0,0.3)] dark:drop-shadow-[0_2px_4px_rgba(0,0,0,0.8)] animate-in fade-in zoom-in duration-300">
                {currentQuestion.targetSquare}
              </span>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
