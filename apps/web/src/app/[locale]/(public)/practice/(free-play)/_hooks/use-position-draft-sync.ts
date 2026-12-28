'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { supportedLocaleFromPathname } from '@/i18n/locale-from-pathname';
import { useLatestRef } from '@blindfold-chess/features/common/client';
import {
  POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS,
  POSITION_DRAFT_RETRY_MS,
  type PositionDraftKind,
  type PositionDraftPayload,
  type PositionDraftSyncStatus,
  clearPendingPositionDraft,
  positionDraftPayloadKey,
  readPendingPositionDraft,
  writePendingPositionDraft,
} from '@blindfold-chess/features/position-draft';

import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';

import { createPositionDraft } from '../_actions/createPositionDraft';
import { deletePositionDraft } from '../_actions/deletePositionDraft';
import { savePositionDraft } from '../_actions/savePositionDraft';
import { markDraftsChanged } from '../_lib/changed-drafts';
import { clearDraft as clearMemorySlot } from '../position-memory/_lib/draft-storage';
import { clearDraft as clearPuzzleSlot } from '../puzzle/_lib/draft-storage';

/**
 * Server draft sync for the puzzle and position-memory creation flows.
 *
 * A *draft* here is the unpublished work a signed-in author keeps on the
 * server (a `position_drafts` row), not the sessionStorage hand-off slot that
 * moves the form between steps. This hook keeps one draft in step with the
 * editor:
 *
 * - **The row is created by the first explicit "Save draft"** (`save()` while
 *   unlinked), never on opening the editor: a row per visit would fill the
 *   per-user draft cap with empty drafts.
 * - **After that, saves are automatic**: 5 seconds
 *   (`POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS`) after the last change, and right
 *   before moving to another step (`flush()`). Without the step-move save, a
 *   draft continued on another device would open with the previous step's
 *   content. `flush()` resolves whether the server took the content, and
 *   the step move stops when it did not: the next step publishes the
 *   server copy, so going on would publish an older revision without any
 *   error. At most one save is in flight; changes made while one is
 *   running are sent together by one follow-up save.
 * - **Every successful save moves the baseline** (`ackKey`, the content the
 *   server last took). `isDirty` compares the editor against it, which is
 *   what an unsaved-changes guard should ask.
 * - **Content the server did not take is kept on the device** (the pending
 *   entry, localStorage through the `PersistentStorage` port): on a network
 *   failure, a rate limit or a refused save, so offline or throttled work
 *   survives a closed tab. A successful save clears it. Network failures and
 *   rate limits retry by themselves (after 60 seconds, or with the next
 *   change); other refusals wait for the author. When a draft is opened again
 *   and a pending entry exists, the hook saves straight away on top of the
 *   revision the entry was edited from; whether that goes through or turns
 *   into a conflict is the server's call (see below). The hook saves the
 *   *editor's* content: the caller is expected to have shown the pending
 *   content already (`resolveInitialPositionDraft`, or the hand-off slot that
 *   holds the same content after a reload).
 * - **Conflicts are detected with an integer revision**, not timestamps:
 *   PostgreSQL keeps microseconds and JavaScript dates milliseconds, so an
 *   `updated_at` comparison can never be exact. A save on top of a revision
 *   the server has moved past is refused as `draftConflict` and the author
 *   chooses which version to keep (`conflict.keepMine()` /
 *   `conflict.useServer()`). Autosave stops until they choose. Last write
 *   wins was rejected because it silently throws away what was written on
 *   the other device.
 *
 * With `enabled: false` (a guest) every operation does nothing.
 */

/** The server draft a creation flow is attached to, and the revision this tab last saw. */
export type PositionDraftLink = { draftId: string; revision: number };

export type UsePositionDraftSyncOptions = {
  kind: PositionDraftKind;
  /** `false` for a guest: every operation does nothing. */
  enabled: boolean;
  /**
   * The draft the editor opened with (from the server seed or the hand-off
   * slot). A later change to a different `draftId` is adopted as a new
   * draft being opened; the link this hook created itself is not re-adopted.
   */
  link: PositionDraftLink | null;
  /** The editor's current content. May be rebuilt on every render. */
  payload: PositionDraftPayload;
  /**
   * The content the draft is opened with is not what the server holds: save it
   * right away, and count it as unsaved until a save goes through.
   */
  saveOnMount?: boolean;
  /** The flow's first step, e.g. `/practice/puzzle/new`, without locale or `?draft=`. */
  firstStepPath: string;
  /**
   * Called after the draft is created and after every successful save, to
   * write the link into the hand-off slot. After the first call the caller
   * also replaces the URL with `?draft=<id>`.
   */
  onLinkChange: (link: PositionDraftLink) => void;
};

export type PositionDraftConflict = {
  /** ISO 8601 time the server's copy was last saved. */
  serverUpdatedAt: string;
  /** Overwrite the server's copy with this editor's content. */
  keepMine(): Promise<void>;
  /** Drop this editor's content and reopen the flow from the server's copy. */
  useServer(): void;
};

export type PositionDraftSync = {
  link: PositionDraftLink | null;
  status: PositionDraftSyncStatus;
  /** The error code of the last failed operation, or `null`. */
  errorCode: string | null;
  /** Linked, and the content differs from what the server last took. */
  isDirty: boolean;
  /** Save now; creates the draft when unlinked. Resolves `true` when the server took the content. */
  save(): Promise<boolean>;
  /**
   * Save pending changes before leaving the step. Resolves `true` when the
   * server holds what is on screen (or nothing is linked yet, so there is no
   * server copy to fall behind), `false` when a linked save did not go
   * through: kept on the device only, rate limited, refused, in conflict, or
   * the draft is gone.
   *
   * The step-move caller must stop on `false`. The next step publishes the
   * draft's server copy, so moving on with content the server never took
   * would publish the older revision instead, and the publish itself would
   * succeed, leaving the author no sign that their last edits were dropped.
   * Never rejects; content that was not saved is still kept on the device
   * and reflected in `status` as before.
   */
  flush(): Promise<boolean>;
  /** Delete the draft on the server and its copies on this device. */
  remove(): Promise<boolean>;
  conflict: PositionDraftConflict | null;
  /** Content that failed to become a new draft in an earlier visit, still on this device. */
  pendingNew: { payload: PositionDraftPayload; discard(): void } | null;
};

type ConflictState = { currentRevision: number; serverUpdatedAt: string };

function clearHandOffSlot(kind: PositionDraftKind): void {
  if (kind === 'puzzle') clearPuzzleSlot();
  else clearMemorySlot();
}

export function usePositionDraftSync(options: UsePositionDraftSyncOptions): PositionDraftSync {
  const { kind, enabled, payload } = options;
  const payloadKey = positionDraftPayloadKey(payload);

  const [link, setLinkState] = useState<PositionDraftLink | null>(null);
  const [ackKey, setAckKeyState] = useState<string | null>(null);
  const [status, setStatus] = useState<PositionDraftSyncStatus>('idle');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [conflictState, setConflictState] = useState<ConflictState | null>(null);
  const [pendingNewPayload, setPendingNewPayload] = useState<PositionDraftPayload | null>(null);

  // Refs mirror the state that async work reads, so a save that finishes
  // after several renders acts on the current link and baseline, not the
  // ones captured when it started.
  const linkRef = useRef<PositionDraftLink | null>(null);
  const ackKeyRef = useRef<string | null>(null);
  const conflictRef = useRef<ConflictState | null>(null);
  const inFlightRef = useRef<Promise<boolean> | null>(null);
  const rerunRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // The prop `link.draftId` already adopted; `undefined` until the first adoption.
  const adoptedPropIdRef = useRef<string | null | undefined>(undefined);
  const savedOnMountForRef = useRef<string | null>(null);

  const payloadRef = useLatestRef(payload);
  // Kept out of every dependency list: a caller passing a fresh closure on
  // each render must not restart saves or re-run the open logic.
  const onLinkChangeRef = useLatestRef(options.onLinkChange);
  const enabledRef = useLatestRef(enabled);
  const firstStepPathRef = useLatestRef(options.firstStepPath);

  const setLink = useCallback((next: PositionDraftLink | null) => {
    linkRef.current = next;
    setLinkState(next);
  }, []);
  const setAckKey = useCallback((next: string | null) => {
    ackKeyRef.current = next;
    setAckKeyState(next);
  }, []);
  const setConflict = useCallback((next: ConflictState | null) => {
    conflictRef.current = next;
    setConflictState(next);
  }, []);

  const clearRetry = useCallback(() => {
    if (retryTimerRef.current !== null) {
      clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    }
  }, []);
  const clearDebounce = useCallback(() => {
    if (debounceTimerRef.current !== null) {
      clearTimeout(debounceTimerRef.current);
      debounceTimerRef.current = null;
    }
  }, []);

  /** Keep content the server did not take; a storage failure must not break the editor. */
  const keepOnDevice = useCallback(
    async (content: PositionDraftPayload, target: PositionDraftLink | null) => {
      try {
        await writePendingPositionDraft(localStorageAdapter, {
          v: 1,
          kind,
          draftId: target?.draftId ?? null,
          baseRevision: target?.revision ?? null,
          payload: content,
          savedAt: new Date().toISOString(),
        });
      } catch {
        // Nothing left to fall back to; the editor still holds the content.
      }
    },
    [kind]
  );

  const forgetOnDevice = useCallback(
    async (draftId: string | null) => {
      try {
        await clearPendingPositionDraft(localStorageAdapter, kind, draftId);
      } catch {
        // A stale entry is re-sent or compared on the next open; harmless.
      }
    },
    [kind]
  );

  // Assigned below; the retry timer calls the latest one.
  const requestSaveRef = useRef<(force?: boolean) => Promise<boolean>>(async () => false);

  const scheduleRetry = useCallback(() => {
    clearRetry();
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      void requestSaveRef.current(true);
    }, POSITION_DRAFT_RETRY_MS);
  }, [clearRetry]);

  /**
   * One request to the server: create when unlinked, otherwise save on top
   * of the linked revision. Never throws.
   */
  const performSave = useCallback(
    async (force: boolean): Promise<boolean> => {
      const content = payloadRef.current;
      const key = positionDraftPayloadKey(content);
      const current = linkRef.current;

      if (current === null) {
        setStatus('saving');
        let created: Awaited<ReturnType<typeof createPositionDraft>>;
        try {
          created = await createPositionDraft({ kind, payload: content });
        } catch {
          await keepOnDevice(content, null);
          setStatus('pendingLocal');
          setErrorCode(null);
          scheduleRetry();
          return false;
        }
        if ('success' in created && created.success) {
          const next = { draftId: created.id, revision: created.revision };
          setLink(next);
          setAckKey(key);
          clearRetry();
          await forgetOnDevice(null);
          setPendingNewPayload(null);
          setStatus('saved');
          setErrorCode(null);
          markDraftsChanged(kind);
          onLinkChangeRef.current(next);
          return true;
        }
        const code = 'error' in created ? created.error : 'unexpected_error';
        await keepOnDevice(content, null);
        if (code === 'rateLimited') {
          setStatus('pendingLocal');
          setErrorCode(code);
          scheduleRetry();
        } else {
          setStatus('error');
          setErrorCode(code);
        }
        return false;
      }

      if (conflictRef.current !== null) return false;
      if (!force && key === ackKeyRef.current) return true;

      setStatus('saving');
      let result: Awaited<ReturnType<typeof savePositionDraft>>;
      try {
        result = await savePositionDraft({
          id: current.draftId,
          baseRevision: current.revision,
          payload: content,
        });
      } catch {
        await keepOnDevice(content, current);
        setStatus('pendingLocal');
        setErrorCode(null);
        scheduleRetry();
        return false;
      }

      if ('success' in result && result.success) {
        const next = { draftId: current.draftId, revision: result.revision };
        setLink(next);
        setAckKey(key);
        clearRetry();
        await forgetOnDevice(current.draftId);
        setStatus('saved');
        setErrorCode(null);
        markDraftsChanged(kind);
        onLinkChangeRef.current(next);
        return true;
      }

      if ('currentRevision' in result && result.error === 'draftConflict') {
        // Keep the losing side on the device too: the author may close the
        // tab before choosing, and reopening then reproduces the conflict
        // instead of losing this content.
        await keepOnDevice(content, current);
        clearRetry();
        setConflict({
          currentRevision: result.currentRevision,
          serverUpdatedAt: result.currentUpdatedAt,
        });
        setStatus('conflict');
        setErrorCode(null);
        return false;
      }

      const code = 'error' in result ? result.error : 'unexpected_error';
      if (code === 'notFound') {
        // Published or deleted on another device. The link stays so the
        // editor keeps its content; there is nothing to save it into.
        setStatus('error');
        setErrorCode(code);
        return false;
      }
      await keepOnDevice(content, current);
      if (code === 'rateLimited') {
        setStatus('pendingLocal');
        setErrorCode(code);
        scheduleRetry();
      } else {
        setStatus('error');
        setErrorCode(code);
      }
      return false;
    },
    [
      kind,
      payloadRef,
      onLinkChangeRef,
      keepOnDevice,
      forgetOnDevice,
      scheduleRetry,
      clearRetry,
      setLink,
      setAckKey,
      setConflict,
    ]
  );

  /**
   * Serialize saves: a request while one is in flight does not send a second
   * one alongside it but marks a follow-up, which the running save sends with
   * the latest content once it finishes. Every caller awaits the same chain.
   */
  const requestSave = useCallback(
    (force = false): Promise<boolean> => {
      if (!enabledRef.current) return Promise.resolve(false);
      if (inFlightRef.current !== null) {
        rerunRef.current = true;
        return inFlightRef.current;
      }
      const run = (async () => {
        try {
          let ok = await performSave(force);
          while (ok && rerunRef.current) {
            rerunRef.current = false;
            ok = await performSave(false);
          }
          return ok;
        } finally {
          rerunRef.current = false;
          inFlightRef.current = null;
        }
      })();
      inFlightRef.current = run;
      return run;
    },
    [enabledRef, performSave]
  );
  useEffect(() => {
    requestSaveRef.current = requestSave;
  }, [requestSave]);

  // Opening a draft (or the editor with none). Runs again only when the
  // caller hands over a different draft id, not for revision updates or the
  // link this hook created itself (the caller echoes that one back).
  const propLinkId = options.link?.draftId ?? null;
  const propLinkRef = useLatestRef(options.link);
  useEffect(() => {
    if (!enabled) return;
    if (adoptedPropIdRef.current === propLinkId) return;
    adoptedPropIdRef.current = propLinkId;
    const propLink = propLinkRef.current;

    if (propLink === null) {
      if (linkRef.current !== null) return;
      // localStorage does not exist during SSR, so it is read here, after
      // mount. No cancellation flag: under StrictMode the effect's second run
      // returns early on `adoptedPropIdRef`, so a cancelled first read would
      // never be redone. The callback re-checks the link instead.
      void readPendingPositionDraft(localStorageAdapter, kind, null)
        .then((entry) => {
          if (entry !== null && linkRef.current === null) {
            setPendingNewPayload(entry.payload);
          }
        })
        .catch(() => {});
      return;
    }

    if (linkRef.current?.draftId === propLink.draftId) return;
    setLink(propLink);
    setAckKey(positionDraftPayloadKey(payloadRef.current));
    setConflict(null);
    setPendingNewPayload(null);
    void readPendingPositionDraft(localStorageAdapter, kind, propLink.draftId)
      .then((entry) => {
        if (entry !== null && linkRef.current?.draftId === propLink.draftId) {
          void requestSave(true);
        }
      })
      .catch(() => {});
  }, [
    enabled,
    kind,
    propLinkId,
    propLinkRef,
    payloadRef,
    requestSave,
    setLink,
    setAckKey,
    setConflict,
  ]);

  // `saveOnMount` may arrive after the draft was adopted (the caller decides
  // it once it has read the device's pending entry), so it is watched rather
  // than read once. One forced save per draft id. The adoption took the
  // editor's content for the server's, which `saveOnMount` says it is not:
  // without taking that back, `flush()` after a failed save would let the
  // author go on to publish the older server copy.
  const saveOnMount = options.saveOnMount === true;
  useEffect(() => {
    if (!enabled || !saveOnMount || link === null) return;
    if (savedOnMountForRef.current === link.draftId) return;
    savedOnMountForRef.current = link.draftId;
    setAckKey(null);
    void requestSave(true);
  }, [enabled, saveOnMount, link, requestSave, setAckKey]);

  // Autosave: 5 seconds after the last change while linked and not in conflict.
  const linkedId = link?.draftId ?? null;
  const inConflict = conflictState !== null;
  useEffect(() => {
    if (!enabled || linkedId === null || inConflict || payloadKey === ackKey) return;
    // A change is also the moment to retry a transient failure, so the
    // 60-second retry gives way to the debounce.
    clearRetry();
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      void requestSave();
    }, POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS);
    return clearDebounce;
  }, [enabled, linkedId, inConflict, payloadKey, ackKey, requestSave, clearRetry, clearDebounce]);

  useEffect(
    () => () => {
      clearDebounce();
      clearRetry();
    },
    [clearDebounce, clearRetry]
  );

  const save = useCallback(async (): Promise<boolean> => {
    if (!enabledRef.current) return false;
    clearDebounce();
    if (conflictRef.current !== null) return false;
    // Not forced: an explicit save of content the server already has is a
    // no-op that resolves `true`, not a request that only bumps the revision.
    return requestSave();
  }, [enabledRef, clearDebounce, requestSave]);

  const flush = useCallback(async (): Promise<boolean> => {
    // A guest, or an unlinked form: there is no server copy for the next
    // step to fall behind, so nothing stands in the way of moving on.
    if (!enabledRef.current) return true;
    const current = linkRef.current;
    // Unlinked: leaving a step does not create a draft; only "Save draft" does.
    if (current === null) return true;
    clearDebounce();
    try {
      if (conflictRef.current !== null) {
        await keepOnDevice(payloadRef.current, current);
        return false;
      }
      if (
        inFlightRef.current === null &&
        positionDraftPayloadKey(payloadRef.current) === ackKeyRef.current
      ) {
        return true;
      }
      const ok = await requestSave();
      // Judged on the baseline rather than on `ok` alone: what counts is that
      // the server ended up with the content on screen now.
      return ok && positionDraftPayloadKey(payloadRef.current) === ackKeyRef.current;
    } catch {
      // `flush` sits in front of navigation; it reports instead of rejecting.
      return false;
    }
  }, [enabledRef, clearDebounce, keepOnDevice, payloadRef, requestSave]);

  const remove = useCallback(async (): Promise<boolean> => {
    if (!enabledRef.current) return false;
    const current = linkRef.current;
    if (current === null) return false;
    let result: Awaited<ReturnType<typeof deletePositionDraft>>;
    try {
      result = await deletePositionDraft({ id: current.draftId });
    } catch {
      setStatus('error');
      setErrorCode(null);
      return false;
    }
    if (
      ('success' in result && result.success) ||
      ('error' in result && result.error === 'notFound')
    ) {
      clearDebounce();
      clearRetry();
      markDraftsChanged(kind);
      clearHandOffSlot(kind);
      await forgetOnDevice(current.draftId);
      setLink(null);
      setAckKey(null);
      setConflict(null);
      setStatus('idle');
      setErrorCode(null);
      return true;
    }
    setStatus('error');
    setErrorCode('error' in result ? result.error : null);
    return false;
  }, [
    enabledRef,
    kind,
    clearDebounce,
    clearRetry,
    forgetOnDevice,
    setLink,
    setAckKey,
    setConflict,
  ]);

  const keepMine = useCallback(async (): Promise<void> => {
    const current = linkRef.current;
    const pending = conflictRef.current;
    if (current === null || pending === null) return;
    // Save on top of the server's revision: this is the author choosing to
    // overwrite it, not a blind retry.
    linkRef.current = { draftId: current.draftId, revision: pending.currentRevision };
    setConflict(null);
    await requestSave(true);
  }, [requestSave, setConflict]);

  const useServer = useCallback((): void => {
    const current = linkRef.current;
    if (current === null) return;
    clearDebounce();
    clearRetry();
    // Both device copies hold the content being discarded; left behind, the
    // hand-off slot would be restored over the server's copy and the pending
    // entry would be saved again on top of it.
    clearHandOffSlot(kind);
    void forgetOnDevice(current.draftId);
    const locale = supportedLocaleFromPathname(window.location.pathname);
    const prefix = locale === undefined ? '' : `/${locale}`;
    window.location.assign(
      `${prefix}${firstStepPathRef.current}?draft=${encodeURIComponent(current.draftId)}`
    );
  }, [kind, clearDebounce, clearRetry, forgetOnDevice, firstStepPathRef]);

  const conflict = useMemo<PositionDraftConflict | null>(
    () =>
      conflictState === null
        ? null
        : { serverUpdatedAt: conflictState.serverUpdatedAt, keepMine, useServer },
    [conflictState, keepMine, useServer]
  );

  const pendingNew = useMemo(
    () =>
      pendingNewPayload === null || link !== null
        ? null
        : {
            payload: pendingNewPayload,
            discard: () => {
              setPendingNewPayload(null);
              void forgetOnDevice(null);
            },
          },
    [pendingNewPayload, link, forgetOnDevice]
  );

  if (!enabled) {
    return {
      link: null,
      status: 'idle',
      errorCode: null,
      isDirty: false,
      save,
      flush,
      remove,
      conflict: null,
      pendingNew: null,
    };
  }

  return {
    link,
    status,
    errorCode,
    isDirty: link !== null && payloadKey !== ackKey,
    save,
    flush,
    remove,
    conflict,
    pendingNew,
  };
}
