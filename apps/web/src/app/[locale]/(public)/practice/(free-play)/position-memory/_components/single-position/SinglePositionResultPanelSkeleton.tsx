import { BoardFrame, BoardSkeleton } from '@/app/_components';

import {
  ExpGainSkeleton,
  SignUpBannerSkeleton,
} from '@/app/[locale]/(public)/practice/_components/skeletons';
import { SectionTitle } from '@/app/[locale]/_components';
import { Skeleton } from '@/app/[locale]/_components/Skeleton';

type Props = {
  /**
   * Static labels rendered as real (localized) text, passed by the caller so
   * this stays a pure presentational component usable from both the server
   * `loading.tsx` (strings via `getTranslations`) and the client-side session
   * finish fallback (strings via `useSafeTranslations`).
   */
  labels: {
    result: string;
    original: string;
    yourRecreation: string;
    requiredKnowledge: string;
  };
  /** Reserve the EXP card (authenticated, EXP-eligible runs). */
  reserveExp?: boolean;
  /** Reserve the sign-up banner (anonymous users). */
  reserveSignUpBanner?: boolean;
};

/**
 * The PagePanel-inner skeleton for the single-position result (`[id]` and custom
 * `[token]`). Mirrors `SinglePositionResult`'s body — result heading, progress
 * bar with its accuracy line, the two-board comparison (each board with its
 * copy-FEN / Lichess row under it), the EXP card / sign-up banner, the two
 * action buttons, and the required-knowledge grid — with NO chrome
 * (PageTitle / PagePanel / Breadcrumb), so the surrounding container drives the
 * rhythm.
 *
 * Shared by three consumers so the session → result transition keeps one stable
 * shape:
 *  - `SinglePositionResultLoadingSkeleton` — the server route loading skeleton
 *    (wraps this in PagePanel + breadcrumb).
 *  - `SinglePositionResultSkeleton` — the inline client finish fallback shown by
 *    the single/custom session while saving + redirecting (rendered inside the
 *    session page's existing PageLayout panel).
 *
 * `ExpGainDisplay` (authenticated) and `SignUpBanner` (anonymous) occupy the
 * same slot above the buttons and are mutually exclusive by auth state; the
 * caller reserves exactly one based on the resolved user.
 */
export function SinglePositionResultPanelSkeleton({
  labels,
  reserveExp = false,
  reserveSignUpBanner = false,
}: Props) {
  return (
    <div className="space-y-6">
      <SectionTitle>{labels.result}</SectionTitle>

      {/* PieceRecreationProgress (common, non-skipped case): label, bar,
          legend, then the accuracy line. */}
      <div>
        <Skeleton className="h-4 w-40 rounded mb-2" />
        <Skeleton className="h-8 w-full rounded-lg" />
        <Skeleton className="h-3 w-full rounded mt-2" />
        <Skeleton className="h-4 w-40 rounded mt-4 mx-auto" />
      </div>

      {/* Board comparison: Original | Your Recreation, each with its FEN row. */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-sm font-medium text-muted-foreground mb-2">{labels.original}</p>
            <BoardFrame>
              <BoardSkeleton />
            </BoardFrame>
          </div>
          <FenActionsSkeleton />
        </div>
        <div className="flex flex-col gap-3">
          <div>
            <p className="text-sm font-medium text-muted-foreground mb-2">
              {labels.yourRecreation}
            </p>
            <BoardFrame>
              <BoardSkeleton />
            </BoardFrame>
          </div>
          <FenActionsSkeleton />
        </div>
      </div>

      {/* ExpGainDisplay (authenticated) / SignUpBanner (anonymous) — same slot. */}
      {reserveExp && <ExpGainSkeleton />}
      {reserveSignUpBanner && <SignUpBannerSkeleton />}

      {/* Action buttons: Try Again / Back to List. (Back to Game appears only
          with a `returnTo`, which the skeleton cannot know.) */}
      <div className="space-y-3">
        <Skeleton className="h-12 w-full rounded-lg" />
        <Skeleton className="h-12 w-full rounded-lg" />
      </div>

      {/* Required Knowledge — SectionTitle + 2-card grid. */}
      <div className="mt-8 space-y-4">
        <SectionTitle>{labels.requiredKnowledge}</SectionTitle>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="p-6 bg-card rounded-md border border-border animate-pulse">
              <div className="flex items-start gap-4">
                <div className="w-9 h-9 bg-muted rounded flex-shrink-0" />
                <div className="flex-1">
                  <div className="h-5 bg-muted rounded w-1/2 mb-2" />
                  <div className="h-4 bg-muted rounded w-3/4" />
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** `FenActions`' row: two small buttons (copy FEN, analyse on Lichess). */
function FenActionsSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-2">
      <Skeleton className="h-9 w-full rounded-lg" />
      <Skeleton className="h-9 w-full rounded-lg" />
    </div>
  );
}
