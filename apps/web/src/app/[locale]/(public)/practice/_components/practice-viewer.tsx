'use client';

import { type ReactNode, createContext, useContext, useEffect, useState } from 'react';

import type { RankSlug } from '@blindfold-chess/features/dojo-ranks';

import type { PracticeMenuType } from '@/lib/practice/registry';

import {
  type PracticeListProgress,
  getPracticeListProgress,
} from '@/app/[locale]/(public)/practice/_actions/getPracticeListProgress';
import { useAuth } from '@/app/[locale]/_contexts/AuthContext';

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
  const { user, isLoading } = useAuth();
  const userId = user?.id;
  const [fetched, setFetched] = useState<{
    readonly userId: string;
    readonly value: PracticeListProgress | null;
  }>();

  useEffect(() => {
    if (userId === undefined) return;
    let cancelled = false;
    getPracticeListProgress()
      .then((value) => {
        if (!cancelled) setFetched({ userId, value });
      })
      // A failed read leaves the cards as a guest's: no mark is better than
      // a wrong one, and nothing else on the list depends on it.
      .catch(() => {
        if (!cancelled) setFetched({ userId, value: null });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const standing = isLoading
    ? undefined
    : userId === undefined
      ? null
      : fetched?.userId === userId
        ? fetched.value
        : undefined;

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

/** Shorthand for one practice's progress, `undefined` while unknown or absent. */
export function usePracticeProgress(menuType: PracticeMenuType) {
  return usePracticeViewer()?.standing?.progress[menuType];
}
