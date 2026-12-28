'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';

import { useRouter } from '@/i18n/routing';
import { flushSync } from 'react-dom';

import type { PositionDraftSync } from './use-position-draft-sync';

/** Longest a step move waits for the URL; after that it goes on regardless. */
const URL_SETTLE_TIMEOUT_MS = 3_000;

export function withDraftParam(path: string, draftId: string | null): string {
  return draftId === null ? path : `${path}?draft=${encodeURIComponent(draftId)}`;
}

/**
 * Keeps the URL of one step of a create flow naming the draft it edits
 * (`?draft=<id>`), so that a reload, a bookmark or the browser's back button
 * opens the draft and not an empty form.
 *
 * @param path - The step's own route, without locale or `?draft=`.
 * @param openedDraftId - The draft the URL names when the step is mounted. A
 *   step that reads it only after mounting reports it with `setNamed`.
 */
export function useDraftUrl(path: string, openedDraftId: string | null) {
  const router = useRouter();
  const [replacingUrl, setReplacingUrl] = useState(false);
  const [isPending, startTransition] = useTransition();
  const namedRef = useRef(openedDraftId);
  const mountedRef = useRef(false);
  const underWayRef = useRef(false);
  const waitersRef = useRef<(() => void)[]>([]);

  const releaseWaiters = useCallback(() => {
    underWayRef.current = false;
    for (const release of waitersRef.current.splice(0)) release();
  }, []);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      releaseWaiters();
    };
  }, [releaseWaiters]);
  useEffect(() => {
    if (!isPending) releaseWaiters();
  }, [isPending, releaseWaiters]);

  const setNamed = useCallback((draftId: string | null) => {
    namedRef.current = draftId;
  }, []);

  const pointUrlAt = useCallback(
    (draftId: string | null) => {
      // A draft can be created by the save sent on leaving. Replacing the URL
      // then would pull the author back to the step they have left.
      if (!mountedRef.current || namedRef.current === draftId) return;
      namedRef.current = draftId;
      flushSync(() => setReplacingUrl(true));
      underWayRef.current = true;
      startTransition(() => router.replace(withDraftParam(path, draftId)));
      setReplacingUrl(false);
    },
    [router, path]
  );

  /**
   * Resolves once the URL says what `pointUrlAt` last asked for. A step move
   * waits for it: the router drops a replacement that is still under way when
   * the next page is pushed, which would leave a history entry without
   * `?draft=`, and the browser's back button would then open an empty form.
   */
  const urlSettled = useCallback((): Promise<void> => {
    if (!underWayRef.current) return Promise.resolve();
    return new Promise((resolve) => {
      const timer = setTimeout(resolve, URL_SETTLE_TIMEOUT_MS);
      waitersRef.current.push(() => {
        clearTimeout(timer);
        resolve();
      });
    });
  }, []);

  return {
    /**
     * True only around the step's own URL replacements, so the unsaved-changes
     * guard does not ask the author about a navigation they did not make.
     */
    replacingUrl,
    /** The draft the URL names now. */
    namedDraftId: useCallback(() => namedRef.current, []),
    setNamed,
    /** Make the URL name `draftId`, or no draft; does nothing when it already does. */
    pointUrlAt,
    urlSettled,
  };
}

/**
 * `sync` for a step whose URL names its draft. Saving before a step move also
 * waits for the URL. Deleting the draft detaches the step and takes the draft
 * out of the URL, where a reload would be a 404 on a row that no longer
 * exists.
 */
export function useSyncFollowedByUrl(
  sync: PositionDraftSync,
  {
    detach,
    pointUrlAt,
    urlSettled,
  }: { detach: () => void } & Pick<ReturnType<typeof useDraftUrl>, 'pointUrlAt' | 'urlSettled'>
): PositionDraftSync {
  return useMemo(
    () => ({
      ...sync,
      flush: async (flushOptions) => {
        const saved = await sync.flush(flushOptions);
        await urlSettled();
        return saved;
      },
      remove: async () => {
        const removed = await sync.remove();
        if (removed) {
          detach();
          pointUrlAt(null);
        }
        return removed;
      },
    }),
    [sync, detach, pointUrlAt, urlSettled]
  );
}
