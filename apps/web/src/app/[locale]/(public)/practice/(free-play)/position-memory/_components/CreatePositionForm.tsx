'use client';

import { useState } from 'react';

import { useSubmitError } from '@/_hooks/useSubmitError';
import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { Button, FormErrorBanner, LocalizedUnsavedChangesDialog } from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';
import { type PositionDraftPayload } from '@blindfold-chess/features/position-draft';
import { flushSync } from 'react-dom';

import type { ChunkOption } from '@/lib/chunks/types';
import type { PositionDraftSeed } from '@/lib/position-drafts/load-for-page';
import type { ThemeOption } from '@/lib/themes/types';

import {
  PendingDraftBanner,
  PositionDraftConflictDialog,
  PositionDraftNotices,
  PositionDraftSaveBar,
} from '@/app/[locale]/(public)/practice/(free-play)/_components/position-draft';
import { usePositionCreateState } from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-position-create-state';
import {
  useAttachedPositionDraftSync,
  usePositionDraftAttachment,
  withDraftParam,
} from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-position-draft-attachment';
import { usePositionDraftHydration } from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-position-draft-hydration';
import { memorySlotToPayload } from '@/app/[locale]/(public)/practice/(free-play)/_lib/position-draft-payload';

import { type PositionMemoryDraftV1, readDraft, writeDraft } from '../_lib/draft-storage';
import { type PositionFormField, validatePositionForm } from '../_lib/position-form-validation';
import { PositionFormFields } from './PositionFormFields';
import { PositionMemoryStepIndicator } from './PositionMemoryStepIndicator';

/**
 * Seed payload when the form is opened via `?from=<id>` on the new page.
 * The author's display name is intentionally ignored when this is present:
 * forks copy the source's title verbatim (GitHub-style — repo name carries
 * over). `themeIds` / `chunkIds` are resolved against the loaded catalogs.
 */
export type PositionForkSeed = {
  sourceId: string;
  sourceTitle: string;
  fen: string;
  title: string;
  description: string;
  themeIds: string[];
  chunkIds: string[];
};

type Props = {
  displayName?: string;
  /**
   * Skip the unsaved-changes navigation guard. Used when the form is
   * rendered behind a guest sign-up overlay: the guest cannot submit, so
   * the guard would otherwise block the sign-up CTA click with a modal
   * that makes no sense in context.
   */
  disableUnsavedGuard?: boolean;
  availableThemes?: ThemeOption[];
  availableChunks?: ChunkOption[];
  /**
   * Fork-source data when the form is opened via `?from=<id>`. When
   * present, every field is seeded from the source row and the default
   * title generator is bypassed. `sourceId` rides through to the preview's
   * `createPosition` call as `forkedFromId` and is re-validated server-side.
   * Draft hydration is skipped so an unrelated leftover draft never silently
   * overwrites the fork's initial state.
   */
  forkSeed?: PositionForkSeed;
  /**
   * Seed only the board position (e.g. "add this game position to memory",
   * passed via `?fen=`). Validated server-side. Unlike a fork it carries no
   * title/tags and shows no provenance line; `forkSeed` wins if both are
   * present.
   */
  injectedFen?: string;
  /**
   * Seed the chunk tag picker (e.g. "add a position for this chunk", passed
   * via `?chunk=<slug-or-id>` and resolved server-side). Merged with any
   * fork-seeded chunks rather than overridden by them.
   */
  injectedChunkIds?: string[];
  /**
   * The member's saved draft when the page was opened with `?draft=<id>`.
   * It owns the initial state (the page passes no other seed with it) and
   * attaches the form to that draft, so edits are saved back to it.
   */
  draftSeed?: PositionDraftSeed;
};

/** The flow's first step, without locale or `?draft=`. */
const FIRST_STEP_PATH = '/practice/position-memory/new';
const PREVIEW_PATH = '/practice/position-memory/new/preview';
/** Where the member's saved drafts are listed. */
const DRAFTS_LIST_HREF = '/mypage/drafts';

/**
 * The hand-off slot this page may restore when it was opened without
 * `?draft=`. A slot that names a draft belongs to that draft's page only:
 * restoring it here would put draft A's leftovers (or those of a draft
 * already published) into a new, unattached form, and its next save would
 * create a copy. The slot keeps its shape — the draft link is two optional
 * fields — because the editing flows read slots through the same hooks.
 */
function readUnattachedSlot(): PositionMemoryDraftV1 | null {
  const slot = readDraft();
  return slot !== null && slot.draftId === undefined ? slot : null;
}

/**
 * Position-memory creation, step one: board, title, description and tags.
 *
 * A signed-in author can keep the work as a server draft ("Save draft"
 * creates it; after that it autosaves and saves again before moving to the
 * preview), and reopen it with `?draft=<id>` on this or another device.
 * Without a draft the form behaves as it always has: the hand-off slot alone
 * carries it to the preview.
 */
export function CreatePositionForm({
  displayName,
  disableUnsavedGuard = false,
  availableThemes = [],
  availableChunks = [],
  forkSeed,
  injectedFen,
  injectedChunkIds,
  draftSeed,
}: Props = {}) {
  const router = useRouter();
  const t = useTranslations('practice.positionMemory.create');
  const tDrafts = useTranslations('practice.positionDrafts');

  const {
    board,
    tags,
    title,
    setTitle,
    description,
    setDescription,
    seeded,
    fieldsChanged,
    applyDraft,
    applyPayload,
    contentPayload,
    draftFields,
  } = usePositionCreateState({
    titlePrefix: 'Position',
    displayName,
    availableThemes,
    availableChunks,
    forkSeed,
    injectedFen,
    injectedChunkIds,
    draftSeed,
  });
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  // The last "Continue" stopped because the draft could not be saved.
  const [continueBlockedBySave, setContinueBlockedBySave] = useState(false);
  const draftsEnabled = !disableUnsavedGuard;
  const attachment = usePositionDraftAttachment({ draftSeed, firstStepPath: FIRST_STEP_PATH });

  // A rejected position has no text control to focus while the board tab
  // is showing, so it anchors on the position block instead.
  const submitError = useSubmitError<PositionFormField>((field) =>
    field === 'title' ? 'title' : board.activeTab === 'board' ? 'position-editor' : 'fen'
  );

  // Slot hydration is silent by design. The slot only exists to carry the
  // form's fields across the `/new → /new/preview` hop, so restoring it on a
  // "Back to edit" return is the expected, unremarkable behavior; no banner
  // is shown. Skipped when the form is seeded from a draft/fork/injection —
  // the seed owns initial state and an unrelated leftover slot would silently
  // overwrite it (an opened draft reads its own slot below). Only a slot that
  // names no draft is restored here (see `readUnattachedSlot`). The slot is
  // NOT cleared here — it is cleared only on a successful create (see the
  // preview step). Position-memory has no side-to-move control, so the side
  // is read back from the FEN.
  usePositionDraftHydration({
    read: readUnattachedSlot,
    enabled: !seeded,
    apply: (draft) => {
      applyDraft(draft);
      board.setSideToMove(isBlackToMoveFromFen(draft.fen) ? 'b' : 'w');
    },
  });

  const sync = useAttachedPositionDraftSync<PositionMemoryDraftV1>(attachment, {
    kind: 'memory',
    draftsEnabled,
    firstStepPath: FIRST_STEP_PATH,
    payload: contentPayload([]),
    readSlot: readDraft,
    writeSlot: writeDraft,
    slotToPayload: memorySlotToPayload,
    currentSlot: draftFields,
    applyOpened: ({ payload, changed, ownSlot }) => {
      if (changed) applyPayload(payload);
      if (ownSlot) {
        board.setActiveTab(ownSlot.activeTab);
        board.setFlipped(ownSlot.flipped);
      } else {
        board.setFlipped(isBlackToMoveFromFen(payload.fen));
      }
    },
  });

  const restorePendingNew = (payload: PositionDraftPayload) => {
    applyPayload(payload);
    board.setFlipped(isBlackToMoveFromFen(payload.fen));
  };

  // A draft whose fork source was deleted or stopped allowing forks cannot be
  // published, and the form deliberately offers no way to drop the fork and
  // publish the content as an original: that would let a copy of someone
  // else's problem go out as the author's own. The server refuses it too
  // (`fork_source_*`); stopping here says why before the preview.
  const forkSourceUnavailable = draftSeed?.references.forkSource === 'unavailable';

  // Attached to a draft, "unsaved" means "not yet on the server" — the
  // baseline moves with every successful save. Unattached, it means
  // "changed from what the form was seeded with", as before drafts existed.
  const contentDirty = sync.link !== null ? sync.isDirty : fieldsChanged;
  const isDirty = !submitted && !attachment.replacingUrl && contentDirty;

  const { isBlocking, confirm, cancel } = useUnsavedChanges({
    isDirty: disableUnsavedGuard ? false : isDirty,
  });

  async function handleContinue() {
    submitError.clear();
    setContinueBlockedBySave(false);
    board.setPositionError(false);
    if (forkSourceUnavailable) return;

    const invalid = validatePositionForm({
      trimmedFen: board.trimmedFen,
      isFenValid: board.isFenValid,
      title,
    });
    if (invalid) {
      submitError.report(invalid.field, t(invalid.key));
      return;
    }

    setPending(true);

    // Save the draft before leaving the step: a draft continued on another
    // device must open with what was on screen here, not with the content of
    // the last autosave up to five seconds earlier. A save that did not reach
    // the server stops here, because the preview publishes the server's copy:
    // going on would publish the previous revision, and successfully, so the
    // author would never learn the last edits were left out. The content
    // stays on this device and the save bar says what went wrong (a conflict
    // opens its own dialog); "Continue" works again once a save goes through.
    // An unattached form resolves `true` and moves on as before.
    const saved = await sync.flush();
    if (!saved) {
      setPending(false);
      setContinueBlockedBySave(true);
      return;
    }
    const attached = attachment.currentLink();

    const ok = writeDraft({
      version: 1,
      ...draftFields(),
      ...attachment.slotLink(),
    });
    if (!ok) {
      setPending(false);
      submitError.report(null, t('draftWriteFailed'));
      return;
    }

    // flushSync ensures the re-render (isDirty → false) completes before
    // router.push triggers the navigation guard check — otherwise the
    // intentional push would fire the LocalizedUnsavedChangesDialog.
    flushSync(() => setSubmitted(true));
    router.push(attached ? withDraftParam(PREVIEW_PATH, attached.draftId) : PREVIEW_PATH);
  }

  return (
    <>
      <div className="space-y-6">
        <PositionMemoryStepIndicator current="position" />

        {draftsEnabled && (
          <>
            <PendingDraftBanner pendingNew={sync.pendingNew} onRestore={restorePendingNew} />
            <PositionDraftNotices references={draftSeed?.references ?? null} />
          </>
        )}

        <FormErrorBanner ref={submitError.summaryRef} message={submitError.formMessage} />

        <PositionFormFields
          board={board}
          tags={tags}
          title={title}
          onTitleChange={setTitle}
          description={description}
          onDescriptionChange={setDescription}
          pending={pending}
          availableThemes={availableThemes}
          availableChunks={availableChunks}
          messageFor={submitError.messageFor}
        />

        {draftsEnabled && <PositionDraftSaveBar sync={sync} canSave listHref={DRAFTS_LIST_HREF} />}

        {/*
         * Only `pending` and an unusable fork source disable this. Blocking
         * the click on an invalid position or an empty title would be silent
         * about which of the two is missing; `handleContinue` says so and
         * moves focus there. The fork case has no fix in this form, so it is
         * stated next to the button instead.
         */}
        <Button
          type="button"
          variant="primary"
          size="lg"
          fullWidth
          disabled={pending || forkSourceUnavailable}
          aria-describedby={forkSourceUnavailable ? 'fork-source-unavailable' : undefined}
          onClick={() => void handleContinue()}
        >
          {t('continueToPreview')}
        </Button>
        {forkSourceUnavailable && (
          <p id="fork-source-unavailable" className="text-sm text-destructive">
            {tDrafts('forkSourceUnavailable')}
          </p>
        )}
        {/*
         * Said next to the button that seemed to do nothing. Not while the
         * conflict dialog is open (it explains itself and holds focus) and
         * gone once a later save succeeds, when "Continue" will work.
         */}
        {continueBlockedBySave && sync.conflict === null && sync.status !== 'saved' && (
          <p role="alert" className="text-sm text-destructive">
            {tDrafts('statusError')}
          </p>
        )}
      </div>

      <PositionDraftConflictDialog conflict={sync.conflict} />
      <LocalizedUnsavedChangesDialog open={isBlocking} onConfirm={confirm} onCancel={cancel} />
    </>
  );
}
