'use client';

import { useCallback, useEffect, useState } from 'react';

import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { useRouter } from '@/i18n/routing';
import { useLatestRef } from '@blindfold-chess/features/common/client';
import { flushSync } from 'react-dom';

/**
 * What a submit attempt decided: either it failed with a message to show, or
 * it succeeded and the author should be sent somewhere. Clearing the stored
 * draft is the caller's job, done before returning the path — the guard is
 * only relaxed after this resolves.
 */
type SubmitOutcome = { error: string } | { path: string };

type Options<TDraft> = {
  /**
   * Reads the draft out of sessionStorage. Called once after mount — never
   * during render, since it must return `null` on the server.
   */
  readDraft: () => TDraft | null;
  /** Where to bounce a direct URL hit that has no draft to preview. */
  fallbackPath: string;
  /** Shown when the submit action throws rather than returning an error. */
  submitErrorMessage: string;
  /**
   * For a flow whose slot may be attached to a server draft: the draft id
   * the slot names, if any. When given, the slot is previewed only if it
   * names the same draft as the URL's `?draft=` (or neither names one);
   * otherwise the author is sent back to the first step of the draft the
   * URL names (`fallbackPath?draft=<id>`), or to the plain first step. A tab
   * that opened draft A must never preview, and publish, the leftovers of
   * draft B. Left out, the URL is not consulted.
   */
  slotDraftId?: (draft: TDraft) => string | undefined;
};

function withDraftParam(path: string, draftId: string | null): string {
  return draftId === null ? path : `${path}?draft=${encodeURIComponent(draftId)}`;
}

/**
 * The state machine behind every "preview your draft, then commit it" step:
 * hydrate the draft from sessionStorage (bouncing back if there is none),
 * guard against losing it to an accidental navigation, and run the submit.
 *
 * Draft reading is deliberately an effect rather than a lazy `useState`
 * initializer: the read returns `null` during SSR (it is window-guarded) but
 * the decoded draft on the first client render, and React requires initial
 * state to match across hydration. Callers render a skeleton until `hydrated`.
 *
 * Both "submit" and "back to edit" flip an internal `submitted` flag inside
 * `flushSync` before navigating, so the unsaved-changes guard has already
 * relaxed by the time our own push fires and does not prompt about it.
 */
export function useDraftPreview<TDraft>({
  readDraft,
  fallbackPath,
  submitErrorMessage,
  slotDraftId,
}: Options<TDraft>) {
  const router = useRouter();

  const [draft, setDraft] = useState<TDraft | null>(null);
  // The URL's `?draft=` once the slot was found to match it; `null` without one.
  const [draftParam, setDraftParam] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);

  // Held in a ref so an inline `() => readEditDraft(id)` does not re-run the
  // effect on every render; `fallbackPath` carries any id it depends on.
  const readDraftRef = useLatestRef(readDraft);
  const slotDraftIdRef = useLatestRef(slotDraftId);

  useEffect(() => {
    const d = readDraftRef.current();
    const readSlotDraftId = slotDraftIdRef.current;
    if (readSlotDraftId === undefined) {
      if (!d) {
        router.replace(fallbackPath);
        return;
      }
      setDraft(d);
      setHydrated(true);
      return;
    }
    // Read from the location in this mount effect, like the slot itself:
    // the preview renders a skeleton until then, so nothing on the server
    // render depends on the query string.
    const urlDraftId = new URLSearchParams(window.location.search).get('draft');
    if (!d || (readSlotDraftId(d) ?? null) !== urlDraftId) {
      router.replace(withDraftParam(fallbackPath, urlDraftId));
      return;
    }
    setDraftParam(urlDraftId);
    setDraft(d);
    setHydrated(true);
  }, [router, fallbackPath, readDraftRef, slotDraftIdRef]);

  const isDirty = hydrated && !submitted;
  const { isBlocking, confirm, cancel } = useUnsavedChanges({ isDirty });

  /** Navigate away from an intact draft on purpose (e.g. "back to edit"). */
  const leave = useCallback(
    (path: string) => {
      flushSync(() => setSubmitted(true));
      router.push(path);
    },
    [router]
  );

  const submit = useCallback(
    async (perform: () => Promise<SubmitOutcome>) => {
      setPending(true);
      setError(null);
      try {
        const outcome = await perform();
        if ('error' in outcome) {
          setError(outcome.error);
          return;
        }
        flushSync(() => setSubmitted(true));
        router.push(outcome.path);
      } catch {
        setError(submitErrorMessage);
      } finally {
        setPending(false);
      }
    },
    [router, submitErrorMessage]
  );

  return {
    draft,
    /** The server draft the previewed slot belongs to (`?draft=`), or `null`. */
    draftParam,
    hydrated,
    pending,
    error,
    isBlocking,
    confirm,
    cancel,
    submit,
    leave,
  };
}
