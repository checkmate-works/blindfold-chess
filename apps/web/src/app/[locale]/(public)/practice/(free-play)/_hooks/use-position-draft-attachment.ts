'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import { useLatestRef } from '@blindfold-chess/features/common/client';
import {
  type PositionDraftKind,
  type PositionDraftPayload,
  countDroppedTags,
  resolveInitialPositionDraft,
} from '@blindfold-chess/features/position-draft';

import type { PositionDraftSeed } from '@/lib/position-drafts/load-for-page';

import { withEditsWhileOpening } from '../_lib/edits-while-opening';
import { newestServerCopy, settledDeviceCopy } from '../_lib/leaving-saves';
import { useDraftUrl, useSyncFollowedByUrl } from './use-draft-url';
import {
  type PositionDraftLink,
  type PositionDraftSync,
  usePositionDraftSync,
} from './use-position-draft-sync';

/** The draft link inside a hand-off slot: absent for work that is not a saved draft. */
type SlotDraftLink = { draftId?: string; draftRevision?: number };

export type PositionDraftAttachment = {
  /** The draft the page opened with, fixed for the life of the form. */
  openedSeed: PositionDraftSeed | undefined;
  /** The draft the form is attached to, or `null` while it is not a saved draft. */
  link: PositionDraftLink | null;
  /** The same link, readable right after an `await` (state is a render behind). */
  currentLink: () => PositionDraftLink | null;
  /** The same link as the two slot fields; empty while unattached. */
  slotLink: () => SlotDraftLink;
  /**
   * True only around the form's own URL replacements, so the unsaved-changes
   * guard does not ask the author about a navigation they did not make.
   */
  replacingUrl: boolean;
  /**
   * The form's content and link are settled; at once when it opened no draft.
   * The step must not be left before: it would go on without its draft.
   */
  opened: boolean;
  /** For {@link useAttachedPositionDraftSync} only. */
  internal: {
    /** An opened draft's initial content is on screen. */
    settled: boolean;
    saveOnMount: boolean;
    openedContent: PositionDraftPayload | null;
    open: (link: PositionDraftLink, content: PositionDraftPayload, saveOnMount: boolean) => void;
    update: (link: PositionDraftLink) => void;
    detach: () => void;
    /** Make the URL name `draftId`, or no draft; does nothing when it already does. */
    pointUrlAt: (draftId: string | null) => void;
    /** Resolves once the URL says what `pointUrlAt` last asked for. */
    urlSettled: () => Promise<void>;
  };
};

/**
 * Which saved draft a position create form is attached to, and the URL that
 * names it. The first half of a pair with {@link useAttachedPositionDraftSync}:
 * the puzzle form builds its step from the link, and the content to save from
 * the step, so the link has to exist before the sync does.
 *
 * @param draftSeed - The draft the page opened with. Read once: after the
 *   first save the page re-renders with `?draft=` and a seed of its own,
 *   which must not reset the editor or open the draft again.
 */
export function usePositionDraftAttachment({
  draftSeed,
  firstStepPath,
}: {
  draftSeed: PositionDraftSeed | undefined;
  firstStepPath: string;
}): PositionDraftAttachment {
  const [openedSeed] = useState(draftSeed);
  const [link, setLink] = useState<PositionDraftLink | null>(null);
  const [settled, setSettled] = useState(false);
  const [saveOnMount, setSaveOnMount] = useState(false);
  const [openedContent, setOpenedContent] = useState<PositionDraftPayload | null>(null);
  const { replacingUrl, pointUrlAt, urlSettled } = useDraftUrl(
    firstStepPath,
    draftSeed?.id ?? null
  );
  const latestLinkRef = useRef<PositionDraftLink | null>(null);

  const update = useCallback((next: PositionDraftLink) => {
    latestLinkRef.current = next;
    setLink(next);
  }, []);
  const open = useCallback(
    (opened: PositionDraftLink, content: PositionDraftPayload, save: boolean) => {
      update(opened);
      setOpenedContent(content);
      setSettled(true);
      setSaveOnMount(save);
    },
    [update]
  );
  const detach = useCallback(() => {
    latestLinkRef.current = null;
    setLink(null);
  }, []);

  const currentLink = useCallback(() => latestLinkRef.current, []);
  const slotLink = useCallback((): SlotDraftLink => {
    const attached = latestLinkRef.current;
    return attached ? { draftId: attached.draftId, draftRevision: attached.revision } : {};
  }, []);

  return {
    openedSeed,
    link,
    currentLink,
    slotLink,
    replacingUrl,
    opened: openedSeed === undefined || settled,
    internal: {
      settled,
      saveOnMount,
      openedContent,
      open,
      update,
      detach,
      pointUrlAt,
      urlSettled,
    },
  };
}

type OpenedContent<Slot> = {
  /**
   * The content to show: the server's, or a newer copy this device holds, with
   * what the author has edited on screen since the form appeared.
   */
  payload: PositionDraftPayload;
  /** `payload` without those edits: the position its solution was entered for. */
  stored: PositionDraftPayload;
  /** `payload` is not what the form was seeded with, so the fields need it applied. */
  changed: boolean;
  /** The hand-off slot, when it belongs to this draft: the view state to return to. */
  ownSlot: Slot | null;
};

/**
 * Keeps a position create form saved to its draft: opens the draft with the
 * newest content this device or the server holds, saves edits
 * (`usePositionDraftSync`), and keeps the hand-off slot and the URL naming
 * the draft the form is attached to.
 */
export function useAttachedPositionDraftSync<Slot extends SlotDraftLink>(
  attachment: PositionDraftAttachment,
  options: {
    kind: PositionDraftKind;
    /** `false` for a guest, who has no drafts. */
    draftsEnabled: boolean;
    firstStepPath: string;
    /**
     * A form that opened no draft shows its initial content, a slot restored
     * into it included. What is on screen then is what the author's changes
     * are measured against.
     */
    contentReady: boolean;
    /** The author is moving on to the next step: nothing is saved by itself. */
    paused: boolean;
    /** The editor's current content. */
    payload: PositionDraftPayload;
    readSlot: () => Slot | null;
    writeSlot: (slot: Slot) => boolean;
    slotToPayload: (slot: Slot) => PositionDraftPayload;
    /** The slot fields on screen now; the draft link in them is ignored. */
    currentSlot: () => Partial<Slot>;
    /** Put an opened draft's content on screen. Called once, before the first save. */
    applyOpened: (opened: OpenedContent<Slot>) => void;
  }
): PositionDraftSync {
  const { kind, draftsEnabled, firstStepPath, payload } = options;
  const { openedSeed, link } = attachment;
  const { settled, saveOnMount, openedContent, open, update, detach, pointUrlAt, urlSettled } =
    attachment.internal;
  // Read by the stable callbacks below, which would otherwise see the
  // options (and through them the fields) of an older render.
  const optionsRef = useLatestRef(options);

  // Opening a saved draft: the device may hold a newer copy of it than the
  // server — the hand-off slot of a "Back" return, or content whose save
  // failed (the pending entry, the latest of the two when both exist, since
  // it is written on every failed save and cleared by every successful one).
  // The slot counts only when it names this draft: another draft's leftovers
  // must not be saved into it. `resolveInitialPositionDraft` decides which
  // content to show. The sync hook is told what the server has of it, and does
  // not go by the screen: the author may be typing already.
  //
  // The seed is not what the server has for a draft some of whose tags were deleted: the seed
  // comes without them while the row still has them, and the server refuses
  // to publish such a row (`draftTagsChanged`), so it is saved right away.
  useEffect(() => {
    if (!openedSeed || !draftsEnabled) return;
    let cancelled = false;
    const shown = payload;
    const slot = optionsRef.current.readSlot();
    const ownSlot = slot !== null && slot.draftId === openedSeed.id ? slot : null;
    void settledDeviceCopy(kind, openedSeed.id).then((deviceCopy) => {
      if (cancelled) return;
      const local =
        deviceCopy ??
        (ownSlot && {
          baseRevision: ownSlot.draftRevision ?? null,
          payload: optionsRef.current.slotToPayload(ownSlot),
        });
      const resolved = resolveInitialPositionDraft(
        newestServerCopy(openedSeed.id, {
          revision: openedSeed.revision,
          payload: openedSeed.payload,
        }),
        local
      );
      const rowHasDeletedTags = countDroppedTags(openedSeed.references) > 0;
      const content = withEditsWhileOpening(resolved.payload, shown, optionsRef.current.payload);
      optionsRef.current.applyOpened({
        payload: content,
        stored: resolved.payload,
        changed: resolved.payload !== openedSeed.payload,
        ownSlot,
      });
      open(
        { draftId: openedSeed.id, revision: resolved.revision },
        // The seed as the form writes it. The solution is not in the form
        // until `applyOpened` has put it there.
        resolved.payload === openedSeed.payload
          ? { ...shown, solution: openedSeed.payload.solution }
          : resolved.payload,
        resolved.saveOnMount || content !== resolved.payload || rowHasDeletedTags
      );
    });
    return () => {
      cancelled = true;
    };
    // Once per mount: the opened seed is fixed and the setters are stable.
    // oxlint-disable-next-line react/exhaustive-deps
  }, []);

  const handleLinkChange = useCallback(
    (next: PositionDraftLink) => {
      update(next);
      // Keep the slot pointing at the draft, so a reload of any step finds
      // it. A slot of another draft is left alone; an unattached one is this
      // form's own only when the form did not open a draft.
      //
      // The new revision is never written next to the content the slot
      // already held. That content is what a "Continue" handed to the next
      // step, possibly several saves ago; reopening the draft takes the slot
      // as "this device's content, based on `draftRevision`", so an old
      // content paired with the newest revision would be saved over the
      // newer server copy without a conflict. The content on screen goes in
      // with the revision instead. It is the content this save sent, or,
      // when the author kept typing while the request was in flight, a later
      // edit of it on this same screen; never an older one. The later edit
      // is safe to pair with the revision: reopening saves it on top of that
      // revision, which only this form's own earlier content occupies, and a
      // save from another device in the meantime has raised the server's
      // revision, so it still conflicts. Pairing with exactly the sent
      // content would need the sync hook to report it, which it does not.
      const { readSlot, writeSlot, currentSlot } = optionsRef.current;
      const slot = readSlot();
      if (
        slot !== null &&
        (slot.draftId === next.draftId || (slot.draftId === undefined && !openedSeed))
      ) {
        writeSlot({
          ...slot,
          ...currentSlot(),
          draftId: next.draftId,
          draftRevision: next.revision,
        });
      }
      pointUrlAt(next.draftId);
    },
    [openedSeed, update, pointUrlAt, optionsRef]
  );

  const sync = usePositionDraftSync({
    kind,
    // An opened draft waits until its initial content is settled, so the
    // hook never sees it as a new, unattached form. It stays enabled after
    // the draft is deleted: the content is still in the editor and becomes a
    // new draft once the author goes on with it.
    enabled: draftsEnabled && (openedSeed ? settled : options.contentReady),
    link,
    openedContent,
    payload,
    saveOnMount,
    firstStepPath,
    paused: options.paused,
    onLinkChange: handleLinkChange,
  });

  // After a deletion the editor content stays, unattached.
  return useSyncFollowedByUrl(sync, { detach, pointUrlAt, urlSettled });
}
