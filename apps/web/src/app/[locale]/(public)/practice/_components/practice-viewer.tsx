'use client';

import { type ReactNode, createContext, useContext } from 'react';

import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';

import type { PracticeMenuType } from '@/lib/practice/registry';

import {
  type PracticeListProgress,
  getPracticeListProgress,
} from '@/app/[locale]/(public)/practice/_actions/getPracticeListProgress';
import { useIsHydrated } from '@/app/[locale]/_hooks/use-is-hydrated';
import { useViewerRead } from '@/app/[locale]/_hooks/use-viewer-read';

/** What the practice list knows of its viewer, and what its cards can ask of it. */
type PracticeViewer = {
  /**
   * The viewer's rank and progress: `undefined` while it is still being
   * read, `null` for a guest (who holds no rank and has no tries here).
   */
  readonly standing: PracticeListProgress | null | undefined;
  /** Opens the introduction of `rank` over the list. */
  readonly openRankSheet: (rank: RankSlug) => void;
};

const PracticeViewerContext = createContext<PracticeViewer | null>(null);

/**
 * Hands the practice list's cards what depends on the viewer, which the
 * static page cannot render: their progress and rank (read once, after
 * hydration, through `getPracticeListProgress`) and a way to open a rank's
 * introduction.
 *
 * A guest is known at once and reads nothing.
 */
export function PracticeViewerProvider({
  openRankSheet,
  children,
}: {
  readonly openRankSheet: (rank: RankSlug) => void;
  readonly children: ReactNode;
}) {
  const standing = useViewerRead(getPracticeListProgress);

  return (
    <PracticeViewerContext.Provider value={{ standing, openRankSheet }}>
      {children}
    </PracticeViewerContext.Provider>
  );
}

/**
 * The practice list's viewer, or `null` outside the list (a module's related
 * practice), where a card shows no progress and its rank badge is a plain
 * link to the rank's page.
 */
export function usePracticeViewer(): PracticeViewer | null {
  return useContext(PracticeViewerContext);
}

/**
 * The viewer's rank and progress for a part to draw, as `standing` on
 * {@link usePracticeViewer}, but `undefined` while the part is hydrating.
 *
 * @description
 * The page is static, so its HTML has no viewer in it, and a part must
 * hydrate as that HTML drew it. The list's cards sit inside a `Suspense`
 * boundary (`useSearchParams`) that can hydrate after the viewer's read has
 * already come back: drawn from `standing` straight away, a card's progress
 * chip then hydrated into HTML that had none, and React threw a hydration
 * mismatch and re-rendered the list on the client. The part draws the
 * viewer from its first render after hydration instead.
 */
export function usePracticeStanding(): PracticeListProgress | null | undefined {
  const standing = usePracticeViewer()?.standing;
  const hydrated = useIsHydrated();
  return hydrated ? standing : undefined;
}

/** Shorthand for one practice's progress, `undefined` while unknown or absent. */
export function usePracticeProgress(menuType: PracticeMenuType) {
  return usePracticeStanding()?.progress[menuType];
}
