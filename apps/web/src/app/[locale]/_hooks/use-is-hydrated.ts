'use client';

import { useSyncExternalStore } from 'react';

const subscribeToNothing = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

/**
 * Whether the calling component is past its hydration, by
 * `useSyncExternalStore` with a constant store: `false` for the server render
 * and for every hydration render, `true` for any render after that. React
 * uses `getServerSnapshot` whenever the fiber being rendered is hydrating,
 * and after committing the hydration it compares that snapshot with
 * `getSnapshot()` and forces a re-render when they differ. That forced
 * re-render is a normal update, so it patches the DOM.
 */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(subscribeToNothing, getClientSnapshot, getServerSnapshot);
}
