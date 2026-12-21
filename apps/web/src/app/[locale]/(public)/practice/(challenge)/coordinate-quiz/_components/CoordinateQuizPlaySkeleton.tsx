import { BoardSkeleton } from '@/app/_components';

import {
  PlayHeaderSkeleton,
  PlayQuitLinkSkeleton,
  PlayScoreCounterSkeleton,
} from '@/app/[locale]/(public)/practice/_components/PlaySkeletonParts';
import { Skeleton } from '@/app/[locale]/_components';

type Props = {
  /**
   * Render the challenge-only lives/timer header row. The training playing
   * screen has no such header, so it defaults to off.
   */
  showHeader?: boolean;
  /**
   * Hold the room of the training screen's "Show starting position" switch,
   * which sits between the board and the score there. The challenge has no
   * such switch and keeps the wider gap under its board.
   */
  showBoardSwitch?: boolean;
};

/**
 * Loading fallback shaped like the coordinate-quiz playing screen
 * (`CoordinateQuizChallengePlaying` / `CoordinateQuizTrainingPlaying`): an
 * optional lives/timer header, the orientation indicator, the square board,
 * the score counter, and the bottom quit/end link.
 *
 * This replaces the result-panel-shaped `PracticeResultSkeleton` for the cases
 * where the next render is the *playing* screen (training's initial question
 * generation; challenge's pre-first-question state). The challenge session
 * still uses `PracticeResultSkeleton` for its `isFinished` state, where it is
 * navigating to the separate result page. The surrounding PageTitle /
 * PageLayout / Breadcrumb chrome is already in the DOM, so this only fills the
 * inner play area.
 */
export function CoordinateQuizPlaySkeleton({ showHeader = false, showBoardSwitch = false }: Props) {
  return (
    <div>
      <div
        className={`-mx-4 text-center overflow-hidden sm:mx-0 ${showBoardSwitch ? 'px-8 pt-8' : 'p-8'}`}
      >
        <div className={`max-w-md mx-auto ${showBoardSwitch ? '' : 'mb-8'}`}>
          {/* Lives (left) + pause/timer (right) header — challenge only */}
          {showHeader && (
            <PlayHeaderSkeleton className="mb-4 flex items-center justify-between min-h-[50px]" />
          )}

          {/* Orientation indicator (dot + label) */}
          <div className="mb-4 flex items-center justify-center gap-2">
            <Skeleton className="h-5 w-5 rounded-full" disableAnimation />
            <Skeleton className="h-5 w-24 rounded-md" disableAnimation />
          </div>

          {/* Square board */}
          <div className="-mx-8 sm:mx-0">
            <BoardSkeleton />
          </div>
        </div>
      </div>

      {/* Label + switch, 44px tall like the real control */}
      {showBoardSwitch && (
        <div className="mt-3 flex min-h-11 items-center justify-center">
          <Skeleton className="h-5 w-40 rounded-md" disableAnimation />
        </div>
      )}

      {/* Score counter */}
      <PlayScoreCounterSkeleton
        className={`flex justify-center items-center gap-12 ${showBoardSwitch ? 'mt-2' : 'mt-4'}`}
      />

      {/* Quit / end-training link */}
      <PlayQuitLinkSkeleton />
    </div>
  );
}
