'use client';

import { useEffect, useRef, useState } from 'react';

import { useLatestRef } from '@blindfold-chess/features/common/client';

type Options<T> = {
  /**
   * Read the draft payload to hydrate from. Each authoring flow owns its own
   * sessionStorage slot: the create flows pass their `readDraft` (one slot
   * per browser), the puzzle edit flow passes `() => readEditDraft(positionId)`
   * (a slot scoped to the position being edited).
   */
  read: () => T | null;
  /**
   * Apply a recovered draft payload onto the form state. Called at most
   * once, only when `read()` returns a non-null payload. The callback
   * is mirrored into a ref so the consumer can pass an inline closure each
   * render without re-firing the hydration effect.
   */
  apply: (draft: T) => void;
  /**
   * Skip the hydration effect entirely. Used when the form is seeded from
   * a fork source (`?from=<id>`) or an injected `?fen=`: the seed owns the
   * initial form state, and silently overwriting it with an unrelated
   * leftover draft would confuse the user mid-fork.
   */
  enabled?: boolean;
};

type Return = {
  /**
   * `true` when an existing draft was found in sessionStorage on mount and
   * applied to the form. Drives the "Draft restored" banner where a form has
   * one; such a form must call `resetHydrated` after an explicit "Start over"
   * so the banner does not linger past the manual reset.
   */
  hydratedFromDraft: boolean;
  resetHydrated: () => void;
  /** The slot has been looked at, and what it held is on screen. */
  ready: boolean;
};

/**
 * Run the once-on-mount draft-hydration handshake shared by the
 * position-memory and puzzle authoring forms.
 *
 * `didHydrate` guards against remounts (e.g. Fast Refresh during dev)
 * clobbering user edits mid-authoring. The draft is intentionally NOT
 * cleared here — it survives round-trips between `/new` and the later steps and is only
 * cleared by explicit "Start over", successful create, or `read` rejecting
 * the blob as corrupt.
 */
export function usePositionDraftHydration<T>({ read, apply, enabled = true }: Options<T>): Return {
  const didHydrate = useRef(false);
  const [hydratedFromDraft, setHydratedFromDraft] = useState(false);
  const [ready, setReady] = useState(false);

  // Mirror callbacks into refs so the once-on-mount effect can call the
  // latest closures without listing them in deps and re-firing every render.
  const applyRef = useLatestRef(apply);
  const readRef = useLatestRef(read);
  const enabledRef = useLatestRef(enabled);

  useEffect(() => {
    if (didHydrate.current) return;
    didHydrate.current = true;
    // Rendered together with what `apply` changes.
    setReady(true);
    const draft = enabledRef.current ? readRef.current() : null;
    if (!draft) return;
    applyRef.current(draft);
    setHydratedFromDraft(true);
  }, [enabledRef, applyRef, readRef]);

  return {
    hydratedFromDraft,
    resetHydrated: () => setHydratedFromDraft(false),
    ready,
  };
}
