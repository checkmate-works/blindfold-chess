'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

type Result = {
  /** True for `resetDelayMs` after a successful copy — drives "Copied!" UI. */
  copied: boolean;
  /** True for `resetDelayMs` after a refused copy — drives "Couldn't copy" UI. */
  failed: boolean;
  /** Write `text` to the clipboard and flip `copied` or `failed` true, then back to false. */
  copy: (text: string) => void;
};

/**
 * Copy-to-clipboard with a transient outcome. The reset timer is cleared on a
 * fresh copy and on unmount so the outcome never resets against a stale timer
 * or after the component is gone.
 *
 * A copy can be refused: a browser or in-app web view may deny the permission,
 * and `navigator.clipboard` does not exist outside a secure context. Neither
 * is a bug to report, so the error is not rethrown, only shown.
 */
export function useCopyToClipboard(resetDelayMs: number): Result {
  const [outcome, setOutcome] = useState<'copied' | 'failed' | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    },
    []
  );

  const copy = useCallback(
    async (text: string) => {
      let next: 'copied' | 'failed' = 'copied';
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        next = 'failed';
      }
      setOutcome(next);
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setOutcome(null), resetDelayMs);
    },
    [resetDelayMs]
  );

  return { copied: outcome === 'copied', failed: outcome === 'failed', copy };
}
