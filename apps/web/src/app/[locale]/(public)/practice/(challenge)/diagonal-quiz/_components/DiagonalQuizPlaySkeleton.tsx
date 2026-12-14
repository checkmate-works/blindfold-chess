import {
  PlayHeaderSkeleton,
  PlayQuitLinkSkeleton,
  PlayScoreCounterSkeleton,
} from '@/app/[locale]/(public)/practice/_components/PlaySkeletonParts';
import { Skeleton } from '@/app/[locale]/_components';

type Props = {
  /**
   * Render the challenge header row placeholder (lives + timer). The training
   * playing screen has no such header, so it defaults to off.
   */
  showHeader?: boolean;
};

/**
 * Loading fallback shaped like the diagonal-quiz playing screen
 * (`DiagonalQuizTrainingPlaying` / `DiagonalQuizPlaying`): an optional lives/timer
 * header, a centered prompt, the large target square, two diagonal input
 * fields, the coordinate keypad, and the score counter.
 *
 * This replaces the result-panel-shaped `PracticeResultSkeleton` for the cases
 * where the next render is the *playing* screen (training's initial batch
 * generation; challenge's pre-first-square state). The challenge session still
 * uses `PracticeResultSkeleton` for its `isFinished` state, where it is
 * navigating to the separate result page. The surrounding PageTitle /
 * PageLayout / Breadcrumb chrome is already in the DOM, so this only fills the
 * inner play area.
 */
export function DiagonalQuizPlaySkeleton({ showHeader = false }: Props) {
  return (
    <div className="max-w-md mx-auto">
      <div className="pt-2 text-center">
        {/* Lives (left) + timer (right) header */}
        {showHeader && (
          <PlayHeaderSkeleton className="flex justify-between items-center mb-4 min-h-[40px]" />
        )}

        {/* Question prompt */}
        <Skeleton className="h-7 w-3/4 mx-auto mb-4 rounded-md" />

        {/* Target square */}
        <div className="mb-6">
          <Skeleton className="h-16 w-24 mx-auto rounded-md" />
        </div>

        {/* Two diagonal input fields (left-aligned label + full-width input) */}
        <div className="space-y-3 mb-6">
          {[0, 1].map((i) => (
            <div key={i}>
              <Skeleton className="h-4 w-24 mb-1 rounded-md" disableAnimation />
              <Skeleton className="h-[52px] w-full rounded-lg" />
            </div>
          ))}
        </div>

        {/* Coordinate keypad: file row, rank row, action row */}
        <div className="flex flex-col gap-2">
          <Skeleton className="h-11 w-full rounded-md" />
          <Skeleton className="h-11 w-full rounded-md" />
          <Skeleton className="mt-1 h-11 w-full rounded-md" />
        </div>
        {/* Score counter */}
        <PlayScoreCounterSkeleton className="mt-8 flex justify-center items-center gap-12" />
      </div>

      {/* Quit / end-training link */}
      <PlayQuitLinkSkeleton />
    </div>
  );
}
