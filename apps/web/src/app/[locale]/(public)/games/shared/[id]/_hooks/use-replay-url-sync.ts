'use client';

import { useEffect, useRef } from 'react';

import { OVERVIEW_TAB_PARAM, overviewTabParamValue } from '../_lib/overview-tab-param';
import type { OverviewView } from './use-review-overview';

type Params = {
  currentPosition: number;
  notationMovesLength: number;
  effectiveFlipped: boolean;
  /** The overview tab actually rendered (see `useReviewOverview`). */
  overviewView: OverviewView;
};

/**
 * Rewrite the current history entry's URL so that the App Router hears of it.
 *
 * The state argument MUST be `null`, not `window.history.state`. The App
 * Router patches `replaceState`, and a state that carries its own `__NA` key
 * reads to that patch as one of the router's internal calls: it forwards the
 * call and skips its own bookkeeping, so `useSearchParams()` and the router's
 * canonical URL keep the previous URL while the address bar shows the new
 * one. Given `null`, the patch copies the router's keys into the entry itself
 * and records the URL. The navigation guard's stack index survives too: its
 * own `replaceState` patch re-stamps it on every call, whatever state is
 * passed.
 *
 * Passing the current state through is what this hook did at first, and
 * `HistoryTraversalRecovery` read the resulting split as a back navigation the
 * router had missed: every tab switch or board flip was reported as "url
 * changed without popstate recovered" and answered with a `router.replace`,
 * the server round-trip this hook exists to avoid. That made up 99 of 100
 * consecutive reports of that message in production (Sentry
 * BLINDFOLD-CHESS-WEB-5N, November to December 2026), on every browser.
 */
function replaceUrl(url: URL) {
  window.history.replaceState(null, '', url);
}

/**
 * Mirror the replay's navigation state in the URL so the address bar tracks
 * the move on the board (`#<half-move>`, Lichess-style), the orientation
 * (`?color=white|black`) and the overview tab (`?tab=ai-review`), and a shared
 * link — or the history entry a back navigation returns to — reopens at the
 * same state. All use `replaceState` (no server round-trip / history spam:
 * stepping through forty moves and three tabs must not be forty-three stops
 * on the back button).
 *
 * The writes are gated behind a "settled" flag: Next's App Router resets the
 * URL to the navigation target once the initial render settles, so any write
 * during load is reverted anyway — and writing the initial move/orientation
 * would just flicker. Shared links keep their state because it is in the loaded
 * URL itself, not written client-side.
 */
export function useReplayUrlSync({
  currentPosition,
  notationMovesLength,
  effectiveFlipped,
  overviewView,
}: Params) {
  const syncReadyRef = useRef(false);
  useEffect(() => {
    const id = window.setTimeout(() => {
      syncReadyRef.current = true;
    }, 0);
    return () => window.clearTimeout(id);
  }, []);

  // Reflect the move on the board in the URL hash (`#<half-move>`).
  useEffect(() => {
    if (!syncReadyRef.current) return;
    const moveNumber =
      currentPosition >= 0 ? currentPosition + 1 : currentPosition === -1 ? notationMovesLength : 0;
    const url = new URL(window.location.href);
    url.searchParams.delete('comment');
    url.hash = moveNumber > 0 ? String(moveNumber) : '';
    replaceUrl(url);
  }, [currentPosition, notationMovesLength]);

  // Reflect the board orientation as `?color=white|black` once the viewer flips.
  useEffect(() => {
    if (!syncReadyRef.current) return;
    const orientationColor = effectiveFlipped ? 'black' : 'white';
    const url = new URL(window.location.href);
    url.searchParams.set('color', orientationColor);
    replaceUrl(url);
  }, [effectiveFlipped]);

  // Reflect the overview tab as `?tab=` once it changes — by the viewer's click
  // or by stepping onto a move (which selects the Discussion). Like the others,
  // the initial tab is not written: a URL that carries none reopens on the
  // page's default, and one that names a tab has it already.
  useEffect(() => {
    if (!syncReadyRef.current) return;
    const url = new URL(window.location.href);
    url.searchParams.set(OVERVIEW_TAB_PARAM, overviewTabParamValue(overviewView));
    replaceUrl(url);
  }, [overviewView]);
}
