'use client';

import { useEffect, useState } from 'react';

import { useAuth } from '@/app/[locale]/_contexts/AuthContext';

/**
 * What `read` (a Server Action) answers for the signed-in viewer, for a
 * static page that cannot render it: read once per user, after hydration.
 * `undefined` while it is being read; `null` for a guest, who is known at
 * once and reads nothing, and when the read fails, so that the page then
 * draws what a guest sees and not something wrong.
 *
 * @param read - Must keep its identity across renders (a module's function).
 */
export function useViewerRead<T>(read: () => Promise<T | null>): T | null | undefined {
  const { user, isLoading } = useAuth();
  const userId = user?.id;
  const [fetched, setFetched] = useState<{
    readonly userId: string;
    readonly value: T | null;
  }>();

  useEffect(() => {
    if (userId === undefined) return;
    let cancelled = false;
    read()
      .then((value) => {
        if (!cancelled) setFetched({ userId, value });
      })
      .catch(() => {
        if (!cancelled) setFetched({ userId, value: null });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, read]);

  if (isLoading) return undefined;
  if (userId === undefined) return null;
  return fetched?.userId === userId ? fetched.value : undefined;
}
