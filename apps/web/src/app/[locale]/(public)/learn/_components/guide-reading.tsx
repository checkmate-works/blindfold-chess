'use client';

import {
  type ReactNode,
  createContext,
  useContext,
  useEffect,
  useState,
  useSyncExternalStore,
} from 'react';

import { useAuth } from '@/app/[locale]/_contexts/AuthContext';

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
  const { user, isLoading } = useAuth();
  const userId = user?.id;
  const [fetched, setFetched] = useState<{
    readonly userId: string;
    readonly value: GuideReadingByRank | null;
  }>();

  useEffect(() => {
    if (userId === undefined) return;
    let cancelled = false;
    getGuideReadingProgress()
      .then((value) => {
        if (!cancelled) setFetched({ userId, value });
      })
      // A failed read leaves the rows as a guest's: no count is better than
      // a wrong one, and the row still opens its guide.
      .catch(() => {
        if (!cancelled) setFetched({ userId, value: null });
      });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const reading: GuideReading = isLoading
    ? undefined
    : userId === undefined
      ? null
      : fetched?.userId === userId
        ? fetched.value
        : undefined;

  return <GuideReadingContext.Provider value={reading}>{children}</GuideReadingContext.Provider>;
}

/**
 * `useSyncExternalStore` with a constant store: `false` for the server render
 * and for every hydration render, `true` for any render after that.
 */
const subscribeToNothing = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * The viewer's guide reading for a row to draw, as the provider holds it,
 * but `undefined` while the row is hydrating: the static HTML has no viewer
 * in it, and a row must hydrate as that HTML drew it, so it draws the
 * viewer from its first render after hydration.
 */
export function useGuideReading(): GuideReading {
  const reading = useContext(GuideReadingContext);
  const hydrated = useSyncExternalStore(subscribeToNothing, getClientSnapshot, getServerSnapshot);
  return hydrated ? reading : undefined;
}
