'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { supportedLocaleFromPathname } from '@/i18n/locale-from-pathname';
import { useLatestRef } from '@blindfold-chess/features/common/client';
import {
  POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS,
  POSITION_DRAFT_RETRY_MS,
  type PendingPositionDraft,
  type PositionDraftKind,
  type PositionDraftPayload,
  type PositionDraftSyncStatus,
  addUnansweredKey,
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
import { untouchedContentKey } from '../_lib/dirty-baseline';
import { leavingSaveSettled, rememberServerCopy, trackLeavingSave } from '../_lib/leaving-saves';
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
 * - **There is no save button; every save is automatic.** The row is created
 *   5 seconds (`POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS`) after the content first
 *   differs from what the editor opened with, and later changes are saved the
 *   same way. Opening the editor and leaving creates nothing: a row per visit
 *   would fill the per-user draft cap with empty drafts. What counts is the
 *   difference and not "is not empty", because a form opens with a default
 *   title, or with everything a fork carries. Deleting the draft leaves its
 *   content in the editor and makes it the new starting point, so that it is
 *   not created again until the author changes something.
 * - **A step move saves first** (`flush()`). Without that, a draft continued
 *   on another device would open with the previous step's content. `flush()`
 *   resolves whether the server took a linked draft's content, and the step
 *   move stops when it did not: the next step publishes the server copy, so
 *   going on would publish an older revision without any error. At most one
 *   save is in flight; changes made while one is running are sent together by
 *   one follow-up save.
 * - **Leaving saves too.** When the editor goes away with unsaved changes they
 *   are kept on the device and sent in the background; when the tab is hidden
 *   or closed they are kept on the device. So nobody has to be asked before
 *   leaving, except while `unsavedAtRisk` says that the author has something
 *   to settle first.
 * - **Every successful save moves the baseline** (`ackKey`, the content the
 *   server last took). `isDirty` compares the editor against it.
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
 * - **Work that is no draft yet has one entry per kind on the device.** Found
 *   on opening, it is either the very content on screen (the step before this
 *   one could not create the draft), which then counts as unsaved, or other
 *   work from an earlier visit, which `pendingNew` offers back. The latter
 *   survives this editor's own draft being created, and is replaced only when
 *   the server refuses that one too: the newer work then has the place.
 * - **A full drafts list does not stop the work** (`draftLimitReached`). The
 *   content stays on the device and can still be published, which needs no
 *   draft. No change can lift the cap, so changes do not ask the server again
 *   (they would use up its hourly allowance of creations); a step move does,
 *   and coming back to the tab, where the author may have been deleting drafts.
 * - **Conflicts are detected with an integer revision**, not timestamps:
 *   PostgreSQL keeps microseconds and JavaScript dates milliseconds, so an
 *   `updated_at` comparison can never be exact. A save on top of a revision
 *   the server has moved past is refused as `draftConflict` and the author
 *   chooses which version to keep (`conflict.keepMine()` /
 *   `conflict.useServer()`). Autosave stops until they choose. Last write
 *   wins was rejected because it silently throws away what was written on
 *   the other device. A save whose answer was lost is no other device's: the
 *   next one names its content, and the server saves on top of it. The device's
 *   copy names it too, for the next one may come from a later visit.
 * - **A create whose answer was lost does not make a second draft.** The
 *   editor chooses the draft's id and sends the create again under it, also
 *   from a later visit. The server says when the draft exists already, and
 *   the content is saved into that one. When the work is published without a
 *   draft or given up instead, the draft that may exist is deleted.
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
  /**
   * The editor's current content. May be rebuilt on every render. What it is
   * when `enabled` first holds with no `link` is what "changed" is measured
   * against, so `enabled` has to wait until a restored slot is on screen.
   */
  payload: PositionDraftPayload;
  /**
   * What the server holds of the draft in `link`, as the editor writes it.
   * Later changes are measured against this and not against what is on screen
   * when the draft is adopted: the author may have typed by then, and that
   * would pass for saved. Without it, the screen is taken for the server's copy.
   */
  openedContent?: PositionDraftPayload | null;
  /**
   * The content the draft is opened with is not what the server holds: save it
   * right away, and count it as unsaved until a save goes through.
   */
  saveOnMount?: boolean;
  /** The flow's first step, e.g. `/practice/puzzle/new`, without locale or `?draft=`. */
  firstStepPath: string;
  /**
   * The content is being published, or the author is moving to another step:
   * nothing is saved by itself. `flush()` still works.
   */
  paused?: boolean;
  /**
   * Called after the draft is created and after every successful save, to
   * write the link into the hand-off slot. After the first call the caller
   * also replaces the URL with `?draft=<id>`. Also called for the save sent on
   * leaving, when the editor is already gone.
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
  /**
   * There are changes the server does not have: for a draft, against what it
   * last took; for work that is no draft yet, against what the editor opened
   * with.
   */
  isDirty: boolean;
  /**
   * Leaving now could lose changes, or leaves something for the author to
   * settle: the server refused them, they are in conflict with another device,
   * or keeping them on this device would push out the work `pendingNew` still
   * offers. Changes that are merely waiting for the next save, or for the
   * network, are not at risk. This is what an unsaved-changes guard asks.
   */
  unsavedAtRisk: boolean;
  /**
   * Save pending changes before leaving the step. For a draft, resolves `true`
   * when the server holds what is on screen, and `false` when the save did not
   * go through: kept on the device only, rate limited, refused, in conflict,
   * or the draft is gone.
   *
   * The step-move caller must stop on `false`. The next step publishes the
   * draft's server copy, so moving on with content the server never took
   * would publish the older revision instead, and the publish itself would
   * succeed, leaving the author no sign that their last edits were dropped.
   *
   * Work that is no draft yet becomes one here if it has changed. When that
   * fails it still resolves `true`: there is no server copy to fall behind,
   * and the next step takes the content from the hand-off slot.
   *
   * Never rejects; content that was not saved is kept on the device and
   * reflected in `status`.
   *
   * @param options.createDraft - `false` not to start a draft, for publishing,
   *   which would delete it again. One already being created is waited for.
   */
  flush(options?: { createDraft?: boolean }): Promise<boolean>;
  /** Delete the draft on the server and its copies on this device. */
  remove(): Promise<boolean>;
  /** Take what is on screen for untouched, after the form was reset. Only for work that is no draft. */
  markUntouched(): void;
  /** The content is published: forget what this device keeps of it. */
  forgetPublished(): Promise<void>;
  conflict: PositionDraftConflict | null;
  /** Other work that failed to become a draft in an earlier visit, still on this device. */
  pendingNew: {
    payload: PositionDraftPayload;
    /** The caller has put `payload` into the editor: from now on it is this editor's work. */
    adopt(): void;
    discard(): void;
  } | null;
};

type ConflictState = { currentRevision: number; serverUpdatedAt: string };

function clearHandOffSlot(kind: PositionDraftKind): void {
  if (kind === 'puzzle') clearPuzzleSlot();
  else clearMemorySlot();
}

export function usePositionDraftSync(options: UsePositionDraftSyncOptions): PositionDraftSync {
  const { kind, enabled, payload } = options;
  const paused = options.paused === true;
  const payloadKey = positionDraftPayloadKey(payload);

  const [link, setLinkState] = useState<PositionDraftLink | null>(null);
  const [ackKey, setAckKeyState] = useState<string | null>(null);
  const [status, setStatus] = useState<PositionDraftSyncStatus>('idle');
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [conflictState, setConflictState] = useState<ConflictState | null>(null);
  const [pendingNewEntry, setPendingNewState] = useState<PendingPositionDraft | null>(null);
  // What "changed" is measured against while there is no draft: `undefined`
  // until the editor is open, `null` when its content counts as unsaved as it
  // is (an earlier save of it failed).
  const [untouchedKey, setUntouchedState] = useState<string | null | undefined>(undefined);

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
  const untouchedKeyRef = useRef<string | null | undefined>(undefined);
  const pendingNewRef = useRef<PendingPositionDraft | null>(null);
  // The draft id (`null`: no draft yet) under which this editor's content is
  // kept on the device, `undefined` when it is not.
  const keptAsRef = useRef<string | null | undefined>(undefined);
  const limitReachedRef = useRef(false);
  // What was sent for a draft without an answer so far. The server may have
  // stored it, and must not take it for another device's save. Of another
  // draft, or `null`, until the first save has looked at the device's copy.
  const unansweredRef = useRef<{ draftId: string; keys: string[] } | null>(null);
  // The id this editor's work is created under, from the first attempt until
  // the draft is known to exist.
  const newDraftIdRef = useRef<string | null>(null);
  // The draft was published or deleted elsewhere: nothing to save into.
  const goneRef = useRef(false);
  const mountedRef = useRef(false);

  const payloadRef = useLatestRef(payload);
  // Kept out of every dependency list: a caller passing a fresh closure on
  // each render must not restart saves or re-run the open logic.
  const onLinkChangeRef = useLatestRef(options.onLinkChange);
  const enabledRef = useLatestRef(enabled);
  const pausedRef = useLatestRef(paused);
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

  const setUntouchedKey = useCallback((next: string | null) => {
    untouchedKeyRef.current = next;
    setUntouchedState(next);
  }, []);
  const setPendingNew = useCallback((next: PendingPositionDraft | null) => {
    pendingNewRef.current = next;
    setPendingNewState(next);
  }, []);
  /** Go on with work kept on the device as this editor's own, still unsaved. */
  const takeOverNew = useCallback(
    (entry: PendingPositionDraft) => {
      keptAsRef.current = null;
      newDraftIdRef.current = entry.newDraftId ?? null;
      if (entry.newDraftId !== undefined) {
        unansweredRef.current = { draftId: entry.newDraftId, keys: entry.unansweredKeys ?? [] };
      }
      setUntouchedKey(null);
    },
    [setUntouchedKey]
  );

  /** `isDirty` for work that outlives a render. */
  const isDirtyNow = useCallback((): boolean => {
    if (linkRef.current !== null) {
      return positionDraftPayloadKey(payloadRef.current) !== ackKeyRef.current;
    }
    return (
      untouchedKeyRef.current !== undefined &&
      untouchedContentKey(payloadRef.current) !== untouchedKeyRef.current
    );
  }, [payloadRef]);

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

  /**
   * Keep content the server did not take. Resolves whether the device has it
   * now; a storage failure must not break the editor.
   */
  const keepOnDevice = useCallback(
    async (content: PositionDraftPayload, target: PositionDraftLink | null): Promise<boolean> => {
      keptAsRef.current = target?.draftId ?? null;
      const unanswered = unansweredRef.current;
      const newDraftId = target === null ? newDraftIdRef.current : null;
      const unansweredKeys =
        unanswered !== null && unanswered.draftId === (target?.draftId ?? newDraftId)
          ? unanswered.keys
          : [];
      try {
        await writePendingPositionDraft(localStorageAdapter, {
          v: 1,
          kind,
          draftId: target?.draftId ?? null,
          ...(newDraftId !== null && { newDraftId }),
          baseRevision: target?.revision ?? null,
          payload: content,
          ...(unansweredKeys.length > 0 && { unansweredKeys }),
          savedAt: new Date().toISOString(),
        });
        // Read back, because the storage port swallows a refused write.
        const kept = await readPendingPositionDraft(
          localStorageAdapter,
          kind,
          target?.draftId ?? null
        );
        return kept !== null;
      } catch {
        // Nothing left to fall back to; the editor still holds the content.
        return false;
      }
    },
    [kind]
  );

  const forgetOnDevice = useCallback(
    async (draftId: string | null) => {
      if (keptAsRef.current === draftId) keptAsRef.current = undefined;
      const other = draftId === null ? pendingNewRef.current : null;
      try {
        // The entry of work that is no draft yet belongs to whatever failed
        // last. If that was this editor's content, the work it pushed out goes
        // back in its place.
        if (other !== null) {
          await writePendingPositionDraft(localStorageAdapter, other);
        } else {
          await clearPendingPositionDraft(localStorageAdapter, kind, draftId);
        }
      } catch {
        // A stale entry is re-sent or compared on the next open; harmless.
      }
    },
    [kind]
  );

  /**
   * Delete the draft a create without an answer may have made, whose work is
   * published or given up: the drafts list would go on showing it. Only as
   * that create wrote it, at revision 1: the author may have found the draft
   * in the list and gone on with it there. Never rejects. When it fails, the
   * draft stays in the list, where it can be deleted by hand; that must not
   * hold up what the author is doing.
   */
  const deleteUnanswered = useCallback(
    async (id: string | null | undefined, unansweredKeys: readonly string[] = []) => {
      if (!id || unansweredKeys.length === 0) return;
      try {
        const result = await deletePositionDraft({ id, revision: 1 });
        if ('success' in result && result.success) markDraftsChanged(kind);
      } catch {
        // See above.
      }
    },
    [kind]
  );

  /** This editor's work will not become a draft: what comes next is other work. */
  const giveUpNewDraft = useCallback(async (): Promise<void> => {
    const id = newDraftIdRef.current;
    if (id === null) return;
    newDraftIdRef.current = null;
    // A create under way may still be answered, and the editor linked to it.
    await inFlightRef.current?.catch(() => false);
    const unanswered = unansweredRef.current;
    if (linkRef.current !== null || unanswered?.draftId !== id) return;
    await deleteUnanswered(id, unanswered.keys);
  }, [deleteUnanswered]);

  /** The saves of a draft without an answer, those of an earlier visit included. */
  const unansweredKeysOf = useCallback(
    async (draftId: string): Promise<string[]> => {
      if (unansweredRef.current?.draftId === draftId) return unansweredRef.current.keys;
      try {
        const kept = await readPendingPositionDraft(localStorageAdapter, kind, draftId);
        return kept?.unansweredKeys ?? [];
      } catch {
        return [];
      }
    },
    [kind]
  );

  // Assigned below; the retry timer calls the latest one.
  const requestSaveRef = useRef<(force?: boolean) => Promise<boolean>>(async () => false);

  const scheduleRetry = useCallback(() => {
    clearRetry();
    // Once the editor is gone, its content is left to the device's copy.
    if (!mountedRef.current) return;
    retryTimerRef.current = setTimeout(() => {
      retryTimerRef.current = null;
      void requestSaveRef.current(true);
    }, POSITION_DRAFT_RETRY_MS);
  }, [clearRetry]);

  /**
   * What a save that did not go through leaves behind: the content on this
   * device, the reason on screen, and another attempt when waiting can help.
   *
   * @param code - The server's reason, or `null` when it could not be reached.
   */
  const keepAfterFailure = useCallback(
    async (
      content: PositionDraftPayload,
      target: PositionDraftLink | null,
      code: string | null
    ): Promise<void> => {
      const kept = await keepOnDevice(content, target);
      const retry = code === null || code === 'rateLimited';
      setStatus(retry && kept ? 'pendingLocal' : 'error');
      setErrorCode(code);
      if (retry) scheduleRetry();
    },
    [keepOnDevice, scheduleRetry]
  );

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
        if (!isDirtyNow()) return true;
        if (limitReachedRef.current && !force) {
          await keepOnDevice(content, null);
          setStatus('error');
          setErrorCode('draftLimitReached');
          return false;
        }
        setStatus('saving');
        const id = (newDraftIdRef.current ??= crypto.randomUUID());
        const unanswered = unansweredRef.current?.draftId === id ? unansweredRef.current.keys : [];
        // Named before the answer: the tab may be closed while waiting for it.
        unansweredRef.current = { draftId: id, keys: addUnansweredKey(unanswered, key) };
        let created: Awaited<ReturnType<typeof createPositionDraft>>;
        try {
          created = await createPositionDraft({ id, kind, payload: content });
        } catch {
          await keepAfterFailure(content, null, null);
          return false;
        }
        if ('success' in created && created.success) {
          const next = { draftId: created.id, revision: created.revision };
          newDraftIdRef.current = null;
          rememberServerCopy(next.draftId, { revision: next.revision, payload: content });
          limitReachedRef.current = false;
          unansweredRef.current = { draftId: next.draftId, keys: [] };
          setLink(next);
          setAckKey(key);
          clearRetry();
          await forgetOnDevice(null);
          setStatus('saved');
          setErrorCode(null);
          markDraftsChanged(kind);
          onLinkChangeRef.current(next);
          return true;
        }
        unansweredRef.current = { draftId: id, keys: unanswered };
        const code = 'error' in created ? created.error : 'unexpected_error';
        if (code === 'draftExists') {
          // An earlier create went through without its answer coming back. It
          // wrote revision 1, so the content goes on top of that, by the
          // follow-up save.
          const next = { draftId: id, revision: 1 };
          await keepOnDevice(content, next);
          newDraftIdRef.current = null;
          limitReachedRef.current = false;
          setLink(next);
          setAckKey(null);
          await forgetOnDevice(null);
          markDraftsChanged(kind);
          onLinkChangeRef.current(next);
          rerunRef.current = true;
          return true;
        }
        limitReachedRef.current = code === 'draftLimitReached';
        await keepAfterFailure(content, null, code);
        return false;
      }

      if (conflictRef.current !== null) return false;
      if (!force && key === ackKeyRef.current) return true;

      setStatus('saving');
      const unansweredKeys = await unansweredKeysOf(current.draftId);
      // Named before the answer: the tab may be closed while waiting for it.
      unansweredRef.current = {
        draftId: current.draftId,
        keys: addUnansweredKey(unansweredKeys, key),
      };
      let result: Awaited<ReturnType<typeof savePositionDraft>>;
      try {
        result = await savePositionDraft({
          id: current.draftId,
          baseRevision: current.revision,
          payload: content,
          ...(unansweredKeys.length > 0 && { unansweredKeys }),
        });
      } catch {
        await keepAfterFailure(content, current, null);
        return false;
      }

      const saved = 'success' in result && result.success;
      unansweredRef.current = { draftId: current.draftId, keys: saved ? [] : unansweredKeys };
      if ('success' in result && result.success) {
        const next = { draftId: current.draftId, revision: result.revision };
        rememberServerCopy(next.draftId, { revision: next.revision, payload: content });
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
        goneRef.current = true;
        setStatus('error');
        setErrorCode(code);
        return false;
      }
      await keepAfterFailure(content, current, code);
      return false;
    },
    [
      kind,
      payloadRef,
      onLinkChangeRef,
      isDirtyNow,
      keepOnDevice,
      keepAfterFailure,
      forgetOnDevice,
      unansweredKeysOf,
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
  const openedContentRef = useLatestRef(options.openedContent);
  useEffect(() => {
    if (!enabled) return;
    if (adoptedPropIdRef.current === propLinkId) return;
    adoptedPropIdRef.current = propLinkId;
    const propLink = propLinkRef.current;

    if (propLink === null) {
      if (linkRef.current !== null) return;
      // Set only once: a draft deleted later moves the starting point itself.
      if (untouchedKeyRef.current === undefined) {
        setUntouchedKey(untouchedContentKey(payloadRef.current));
      }
      // localStorage does not exist during SSR, so it is read here, after
      // mount. No cancellation flag: under StrictMode the effect's second run
      // returns early on `adoptedPropIdRef`, so a cancelled first read would
      // never be redone. The callback re-checks the link instead.
      void leavingSaveSettled(kind, null)
        .then(() => readPendingPositionDraft(localStorageAdapter, kind, null))
        .then((entry) => {
          // `keptAsRef`: this editor has written the entry itself meanwhile.
          if (entry === null || linkRef.current !== null || keptAsRef.current === null) return;
          if (untouchedContentKey(entry.payload) === untouchedContentKey(payloadRef.current)) {
            takeOverNew(entry);
          } else {
            setPendingNew(entry);
          }
        })
        .catch(() => {});
      return;
    }

    if (linkRef.current?.draftId === propLink.draftId) return;
    setLink(propLink);
    setAckKey(positionDraftPayloadKey(openedContentRef.current ?? payloadRef.current));
    setConflict(null);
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
    openedContentRef,
    payloadRef,
    requestSave,
    setLink,
    setAckKey,
    setConflict,
    setUntouchedKey,
    setPendingNew,
    takeOverNew,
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

  // Autosave: 5 seconds after the last change, unless a conflict waits.
  const linkedId = link?.draftId ?? null;
  const inConflict = conflictState !== null;
  const isDirty =
    link !== null
      ? payloadKey !== ackKey
      : untouchedKey !== undefined && untouchedContentKey(payload) !== untouchedKey;
  useEffect(() => {
    if (!enabled || paused || inConflict || !isDirty) return;
    // A change is also the moment to retry a transient failure, so the
    // 60-second retry gives way to the debounce.
    clearRetry();
    debounceTimerRef.current = setTimeout(() => {
      debounceTimerRef.current = null;
      void requestSave();
    }, POSITION_DRAFT_AUTOSAVE_DEBOUNCE_MS);
    return clearDebounce;
  }, [
    enabled,
    paused,
    linkedId,
    inConflict,
    isDirty,
    payloadKey,
    ackKey,
    requestSave,
    clearRetry,
    clearDebounce,
  ]);

  // Edited back to what the server has, or to what the editor opened with,
  // after a copy was kept on the device: there is nothing left to keep or to
  // say. The copy would otherwise come up as unsaved work on the next visit.
  useEffect(() => {
    if (!enabled || isDirty || inConflict) return;
    const kept = keptAsRef.current;
    if (kept === undefined || inFlightRef.current !== null) return;
    clearRetry();
    if (kept === null) void giveUpNewDraft();
    void forgetOnDevice(kept).then(() => {
      if (isDirtyNow() || inFlightRef.current !== null) return;
      setStatus(linkRef.current === null ? 'idle' : 'saved');
      setErrorCode(null);
    });
  }, [enabled, isDirty, inConflict, clearRetry, forgetOnDevice, giveUpNewDraft, isDirtyNow]);

  /** Copy unsaved changes to the device; synchronous up to the write itself. */
  const keepUnsaved = useCallback(() => {
    if (!isDirtyNow() || goneRef.current) return;
    const current = linkRef.current;
    // The only copy of the other work is not overwritten for changes that are
    // still to be sent. `unsavedAtRisk` has the author asked instead.
    if (current === null && pendingNewRef.current !== null) return;
    void keepOnDevice(payloadRef.current, current);
  }, [isDirtyNow, keepOnDevice, payloadRef]);

  const leave = useCallback(() => {
    clearDebounce();
    clearRetry();
    if (!enabledRef.current || pausedRef.current) return;
    if (!isDirtyNow() && inFlightRef.current === null) return;
    keepUnsaved();
    if (conflictRef.current !== null || goneRef.current) return;
    trackLeavingSave(kind, linkRef.current?.draftId ?? null, requestSaveRef.current(true));
  }, [kind, enabledRef, pausedRef, isDirtyNow, keepUnsaved, clearDebounce, clearRetry]);
  const leaveRef = useLatestRef(leave);

  // The editor goes away: another page of the site, or the tab. A closing tab
  // may not finish a request, and a phone may end a hidden one without a word,
  // so there only the device copy counts; it is written while still possible.
  useEffect(() => {
    mountedRef.current = true;
    const onVisibilityChange = () => {
      if (!enabledRef.current || pausedRef.current) return;
      if (document.visibilityState === 'hidden') {
        keepUnsaved();
      } else if (limitReachedRef.current && isDirtyNow()) {
        void requestSaveRef.current(true);
      }
    };
    const onPageHide = () => {
      if (enabledRef.current && !pausedRef.current) keepUnsaved();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      mountedRef.current = false;
      // The latest `leave`, not the one of the first render.
      // oxlint-disable-next-line react/exhaustive-deps
      leaveRef.current();
    };
  }, [enabledRef, pausedRef, leaveRef, keepUnsaved, isDirtyNow]);

  const flush = useCallback(
    async ({ createDraft = true }: { createDraft?: boolean } = {}): Promise<boolean> => {
      // A guest: there is no server copy for the next step to fall behind.
      if (!enabledRef.current) return true;
      clearDebounce();
      try {
        if (linkRef.current === null) {
          clearRetry();
          if (createDraft && isDirtyNow()) await requestSave(true);
          else await inFlightRef.current;
        }
        const current = linkRef.current;
        if (current === null) return true;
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
        return linkRef.current === null;
      }
    },
    [enabledRef, clearDebounce, clearRetry, isDirtyNow, keepOnDevice, payloadRef, requestSave]
  );

  const remove = useCallback(async (): Promise<boolean> => {
    if (!enabledRef.current) return false;
    clearDebounce();
    clearRetry();
    // A save under way would otherwise land on a row that is going away.
    await inFlightRef.current?.catch(() => false);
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
      // The content stays in the editor. It is not to be created again by
      // itself, only once the author goes on working on it.
      setUntouchedKey(untouchedContentKey(payloadRef.current));
      goneRef.current = false;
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
    payloadRef,
    setUntouchedKey,
    setLink,
    setAckKey,
    setConflict,
  ]);

  const markUntouched = useCallback((): void => {
    if (linkRef.current !== null) return;
    clearDebounce();
    clearRetry();
    void giveUpNewDraft();
    setUntouchedKey(untouchedContentKey(payloadRef.current));
    setStatus('idle');
    setErrorCode(null);
    if (keptAsRef.current === null) void forgetOnDevice(null);
  }, [clearDebounce, clearRetry, giveUpNewDraft, setUntouchedKey, payloadRef, forgetOnDevice]);

  const forgetPublished = useCallback(async (): Promise<void> => {
    clearDebounce();
    clearRetry();
    const draftId = linkRef.current?.draftId ?? null;
    if (draftId !== null || keptAsRef.current === null) await forgetOnDevice(draftId);
    // Waited for, so that the page gone to next does not list the draft.
    await giveUpNewDraft();
  }, [clearDebounce, clearRetry, forgetOnDevice, giveUpNewDraft]);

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
      pendingNewEntry === null || link !== null
        ? null
        : {
            payload: pendingNewEntry.payload,
            adopt: () => {
              // The device's copy stays until a save succeeds, so closing the
              // tab right after this still loses nothing.
              setPendingNew(null);
              takeOverNew(pendingNewEntry);
            },
            discard: () => {
              setPendingNew(null);
              // Unless this editor's content has already taken its place.
              if (keptAsRef.current !== null) void forgetOnDevice(null);
              void deleteUnanswered(pendingNewEntry.newDraftId, pendingNewEntry.unansweredKeys);
            },
          },
    [pendingNewEntry, link, forgetOnDevice, deleteUnanswered, setPendingNew, takeOverNew]
  );

  if (!enabled) {
    return {
      link: null,
      status: 'idle',
      errorCode: null,
      isDirty: false,
      unsavedAtRisk: false,
      flush,
      remove,
      markUntouched,
      forgetPublished,
      conflict: null,
      pendingNew: null,
    };
  }

  return {
    link,
    status,
    errorCode,
    isDirty,
    unsavedAtRisk:
      isDirty && (status === 'error' || inConflict || (link === null && pendingNewEntry !== null)),
    flush,
    remove,
    markUntouched,
    forgetPublished,
    conflict,
    pendingNew,
  };
}
