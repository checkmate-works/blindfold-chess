'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useRouter } from '@/i18n/routing';
import { useLatestRef } from '@blindfold-chess/features/common/client';
import {
  type PositionDraftKind,
  type PositionDraftPayload,
  emptyPositionDraftPayload,
  resolveInitialPositionDraft,
  writePendingPositionDraft,
} from '@blindfold-chess/features/position-draft';

import { localStorageAdapter } from '@/lib/persistent-settings/local-storage-adapter';

import { withEditsWhileOpening } from '../_lib/edits-while-opening';
import { newestServerCopy, settledDeviceCopy } from '../_lib/leaving-saves';
import { useDraftUrl, useSyncFollowedByUrl, withDraftParam } from './use-draft-url';
import {
  type PositionDraftLink,
  type PositionDraftSync,
  usePositionDraftSync,
} from './use-position-draft-sync';

/** The draft link inside a hand-off slot: absent for work that is not a saved draft. */
type DraftSlot = { draftId?: string; draftRevision?: number };

/** Stands in for the content until the slot is read; the sync is off meanwhile. */
const NO_CONTENT = emptyPositionDraftPayload();

export type LaterStepDraftLink<Slot extends DraftSlot> = {
  /** The draft the step is attached to, or `null` while it is not a saved draft. */
  link: PositionDraftLink | null;
  /** The same link, readable right after an `await` (state is a render behind). */
  currentLink: () => PositionDraftLink | null;
  /**
   * The slot, when it belongs to the page's `?draft=`; read it once, after
   * mount. A slot naming draft A opened under `?draft=B` (or under no
   * `?draft=`) would put A's content into B and overwrite it on the next
   * save, and one with no draft opened under `?draft=` would detach the page
   * from its draft. Either way this is `null` and the author is to be sent to
   * `firstStepOfUrlDraft()`. A slot naming a draft must also say which
   * revision it was saved at, or its first save could not be checked for
   * conflicts.
   */
  readOwnSlot: () => Slot | null;
  /** The first step, which opens the URL's draft (or a fresh form) from the server. */
  firstStepOfUrlDraft: () => string;
  /** `path` with `?draft=` naming the attached draft, or as it is without one. */
  withDraftParam: (path: string) => string;
  /** The slot with this step's draft link, or with none (dropping a stale one). */
  withLink: (slot: Slot) => Slot;
  /**
   * True only around the step's own URL replacements, so the unsaved-changes
   * guard does not ask the author about a navigation they did not make.
   */
  replacingUrl: boolean;
  /** For {@link useLaterStepDraftSync} only. */
  internal: {
    /** Attach to `link`, or to no draft with `null`. */
    attach: (link: PositionDraftLink | null) => void;
    /** Make the URL name `draftId`, or no draft; does nothing when it already does. */
    pointUrlAt: (draftId: string | null) => void;
    /** Resolves once the URL says what `pointUrlAt` last asked for. */
    urlSettled: () => Promise<void>;
  };
};

/**
 * Which saved draft a later step of a position create flow is attached to.
 * The first half of a pair with {@link useLaterStepDraftSync}: a step reads
 * its fields from the slot, and the content to save comes from those fields,
 * so the link has to exist before the sync does.
 *
 * The first step has a pair of its own (`usePositionDraftAttachment`),
 * because it opens the draft from the server. A later step takes what the
 * step before it left in the hand-off slot.
 */
export function useLaterStepDraftLink<Slot extends DraftSlot>({
  readSlot,
  firstStepPath,
  stepPath,
}: {
  readSlot: () => Slot | null;
  firstStepPath: string;
  /** This step's own route, without locale or `?draft=`. */
  stepPath: string;
}): LaterStepDraftLink<Slot> {
  const [link, setLink] = useState<PositionDraftLink | null>(null);
  // Which draft the URL names is read with the slot, after mount.
  const { replacingUrl, namedDraftId, setNamed, pointUrlAt, urlSettled } = useDraftUrl(
    stepPath,
    null
  );
  const latestLinkRef = useRef<PositionDraftLink | null>(null);

  const attach = useCallback((next: PositionDraftLink | null) => {
    latestLinkRef.current = next;
    setLink(next);
  }, []);

  return {
    link,
    currentLink: () => latestLinkRef.current,
    readOwnSlot: () => {
      const urlDraftId = new URLSearchParams(window.location.search).get('draft');
      setNamed(urlDraftId);
      const slot = readSlot();
      if (slot === null || (slot.draftId ?? null) !== urlDraftId) return null;
      if (slot.draftId !== undefined && slot.draftRevision === undefined) return null;
      return slot;
    },
    firstStepOfUrlDraft: () => withDraftParam(firstStepPath, namedDraftId()),
    withDraftParam: (path) => withDraftParam(path, latestLinkRef.current?.draftId ?? null),
    withLink: (slot) => {
      const attached = latestLinkRef.current;
      return {
        ...slot,
        draftId: attached?.draftId,
        draftRevision: attached?.revision,
      };
    },
    replacingUrl,
    internal: { attach, pointUrlAt, urlSettled },
  };
}

/**
 * Keeps a later step of a position create flow saved to its draft: settles
 * the content and revision the step opens with, saves edits
 * (`usePositionDraftSync`), and keeps the hand-off slot and the URL naming
 * the draft.
 */
export function useLaterStepDraftSync<Slot extends DraftSlot>(
  stepLink: LaterStepDraftLink<Slot>,
  options: {
    kind: PositionDraftKind;
    /** `false` for a guest, who has no drafts. */
    draftsEnabled: boolean;
    firstStepPath: string;
    /** The slot as `readOwnSlot` gave it, or `null` until it is read. */
    slot: Slot | null;
    readSlot: () => Slot | null;
    writeSlot: (slot: Slot) => boolean;
    slotToPayload: (slot: Slot) => PositionDraftPayload;
    /** `slot` with what is on screen in this step's fields. */
    withEdits: (slot: Slot) => Slot;
    /**
     * Show `device`, a copy of the draft newer than the slot's content
     * `fromSlot`: kept on this device after a failed save, or saved by a step
     * the author left with the browser's back button. What the author has
     * edited on this step by then is already in it. Return `false` when
     * the two differ in something this step does not edit: the author is then
     * sent to the first step, which opens the draft preferring that copy.
     */
    adoptDeviceCopy: (device: PositionDraftPayload, fromSlot: PositionDraftPayload) => boolean;
    /** What the step shows on opening is not what the server holds: save it right away. */
    saveOnOpen?: boolean;
    /**
     * The content is being published, or the author is moving to another step:
     * nothing is saved by itself.
     */
    paused: boolean;
  }
): {
  sync: PositionDraftSync;
  /**
   * The step's content and link are settled: an unattached slot as soon as it
   * is read, an attached one once the device's copy has been looked at. The
   * step must not be left before: it would go on without its draft.
   */
  opened: boolean;
} {
  const router = useRouter();
  const { kind, draftsEnabled, firstStepPath, slot, slotToPayload, withEdits } = options;
  const { link } = stepLink;
  const { attach, pointUrlAt, urlSettled } = stepLink.internal;
  const [saveOnMount, setSaveOnMount] = useState(false);
  const [openedContent, setOpenedContent] = useState<PositionDraftPayload | null>(null);
  const [linkSettled, setLinkSettled] = useState(false);
  // Read by the stable callbacks below, which would otherwise see the
  // options (and through them the fields) of an older render.
  const optionsRef = useLatestRef(options);
  const stepLinkRef = useLatestRef(stepLink);

  const slotRead = slot !== null;
  const openStarted = useRef(false);
  useEffect(() => {
    if (slot === null || openStarted.current) return;
    openStarted.current = true;
    if (!draftsEnabled || slot.draftId === undefined || slot.draftRevision === undefined) return;
    const draftId = slot.draftId;
    const slotRevision = slot.draftRevision;
    const slotPayload = slotToPayload(slot);
    const shown = slotToPayload(withEdits(slot));
    void settledDeviceCopy(kind, draftId).then((deviceCopy) => {
      const resolved = resolveInitialPositionDraft(
        newestServerCopy(draftId, { revision: slotRevision, payload: slotPayload }),
        deviceCopy
      );
      const content = withEditsWhileOpening(
        resolved.payload,
        shown,
        slotToPayload(optionsRef.current.withEdits(slot))
      );
      const edited = content !== resolved.payload;
      if (
        resolved.payload !== slotPayload &&
        !optionsRef.current.adoptDeviceCopy(content, slotPayload)
      ) {
        const goToFirstStep = () => router.replace(withDraftParam(firstStepPath, draftId));
        if (!edited) {
          goToFirstStep();
          return;
        }
        // The first step opens the draft preferring the device's copy.
        void writePendingPositionDraft(localStorageAdapter, {
          v: 1,
          kind,
          draftId,
          baseRevision: resolved.revision,
          payload: content,
          ...(deviceCopy?.unansweredKeys && { unansweredKeys: deviceCopy.unansweredKeys }),
          savedAt: new Date().toISOString(),
        }).then(goToFirstStep, goToFirstStep);
        return;
      }
      attach({ draftId, revision: resolved.revision });
      // The slot's content as this step writes it, e.g. without deleted tags.
      setOpenedContent(resolved.payload === slotPayload ? shown : resolved.payload);
      setSaveOnMount(resolved.saveOnMount || edited || optionsRef.current.saveOnOpen === true);
      setLinkSettled(true);
    });
    // Once, when the slot has been read; the setters are stable.
    // oxlint-disable-next-line react/exhaustive-deps
  }, [slotRead]);

  const handleLinkChange = useCallback(
    (next: PositionDraftLink) => {
      attach(next);
      // Keep the slot pointing at the draft, so a reload of any step finds
      // it. The slot is this step's own when it names this draft, or names
      // none because this step has just created the draft; a slot
      // deleted with its draft stays gone until the next move writes it.
      // What is on screen goes in with the new revision: a reload takes the
      // slot for the server's copy at that revision, so older content left
      // beside a newer revision would be saved back over the newer one.
      const current = optionsRef.current.readSlot();
      if (current !== null && (current.draftId === next.draftId || current.draftId === undefined)) {
        optionsRef.current.writeSlot(
          stepLinkRef.current.withLink(optionsRef.current.withEdits(current))
        );
      }
      pointUrlAt(next.draftId);
    },
    [attach, pointUrlAt, optionsRef, stepLinkRef]
  );

  const opened = slot !== null && (slot.draftId === undefined || linkSettled);

  const sync = usePositionDraftSync({
    kind,
    // Nothing is synced until the content is settled, so the hook never takes
    // a half-open step for the server's copy.
    enabled: draftsEnabled && opened,
    link,
    openedContent,
    payload: slot === null ? NO_CONTENT : slotToPayload(withEdits(slot)),
    saveOnMount,
    firstStepPath,
    paused: options.paused,
    onLinkChange: handleLinkChange,
  });

  // After a deletion the step's content stays, unattached (the hook also
  // cleared the slot; the next move writes it again).
  const detach = useCallback(() => attach(null), [attach]);
  const stepSync = useSyncFollowedByUrl(sync, { detach, pointUrlAt, urlSettled });

  return { sync: stepSync, opened };
}
