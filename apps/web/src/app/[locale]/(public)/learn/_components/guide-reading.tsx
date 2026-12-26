'use client';

import { type ReactNode, createContext, useContext } from 'react';

import { useIsHydrated } from '@/app/[locale]/_hooks/use-is-hydrated';
import { useViewerRead } from '@/app/[locale]/_hooks/use-viewer-read';

import {
  type GuideReadingByRank,
  getGuideReadingProgress,
} from '../_actions/getGuideReadingProgress';

/**
 * How far the viewer has read each guide: `undefined` while it is being
 * read, `null` for a guest.
 */
type GuideReading = GuideReadingByRank | null | undefined;

const GuideReadingContext = createContext<GuideReading>(undefined);

/**
 * Hands the learn contents' guide rows how far the viewer has read each
 * guide, which the static page cannot render: read once, after hydration,
 * through `getGuideReadingProgress`. A guest is known at once and reads
 * nothing.
 */
export function GuideReadingProvider({ children }: { readonly children: ReactNode }) {
  const reading: GuideReading = useViewerRead(getGuideReadingProgress);

  return <GuideReadingContext.Provider value={reading}>{children}</GuideReadingContext.Provider>;
}

/**
 * The viewer's guide reading for a row to draw, as the provider holds it,
 * but `undefined` while the row is hydrating: the static HTML has no viewer
 * in it, and a row must hydrate as that HTML drew it, so it draws the
 * viewer from its first render after hydration.
 */
export function useGuideReading(): GuideReading {
  const reading = useContext(GuideReadingContext);
  const hydrated = useIsHydrated();
  return hydrated ? reading : undefined;
}
