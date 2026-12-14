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
};

/**
 * Loading fallback shaped like the board-symmetry playing screen
 * (`BoardSymmetryPlaying` / `BoardSymmetryTrainingPlaying`): an optional
 * lives/timer header, the question sentence, the `square → ?` transform display,
 * the file/rank coordinate keypad, the score counter, and the bottom quit/end
 * link.
 *
 * This replaces the result-panel-shaped `PracticeResultSkeleton` for the cases
 * where the next render is the *playing* screen (training's initial problem
 * generation; challenge's pre-first-problem state). The challenge session still
 * uses `PracticeResultSkeleton` for its `isFinished` state, where it is
 * navigating to the separate result page. The surrounding PageTitle /
 * PageLayout / Breadcrumb chrome is already in the DOM, so this only fills the
 * inner play area.
 */
export function BoardSymmetryPlaySkeleton({ showHeader = false }: Props) {
  return (
    <div className="max-w-md mx-auto">
      <div className="pt-2">
        <div className="p-8 text-center overflow-hidden">
          {/* Lives (left) + pause/timer (right) header — challenge only */}
          {showHeader && (
            <PlayHeaderSkeleton className="mb-4 flex justify-between items-center min-h-[40px]" />
          )}

          {/* Question sentence */}
          <Skeleton className="mx-auto mb-4 h-6 w-3/4 rounded-md" disableAnimation />

          {/* `square → ?` transform display */}
          <div className="mb-8">
            <Skeleton className="mx-auto mb-4 h-[60px] w-48 rounded-md" />
          </div>

          {/* File/rank coordinate keypad + keyboard hint */}
          <div className="space-y-4 -mx-8 sm:mx-0">
            <div className="flex flex-col gap-2 max-w-md mx-auto">
              <Skeleton className="h-9 w-full rounded-md" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
            <Skeleton className="mx-auto h-4 w-40 rounded-md" disableAnimation />
          </div>
        </div>
        {/* Score counter */}
        <PlayScoreCounterSkeleton className="mt-8 flex justify-center items-center gap-12" />
      </div>

      {/* Quit / end-training link */}
      <PlayQuitLinkSkeleton />
    </div>
  );
}
