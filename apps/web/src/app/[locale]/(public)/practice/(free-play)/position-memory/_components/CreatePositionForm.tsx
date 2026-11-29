'use client';

import { useState } from 'react';

import { useSubmitError } from '@/_hooks/useSubmitError';
import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import { Button, FormErrorBanner, LocalizedUnsavedChangesDialog } from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';
import { flushSync } from 'react-dom';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import { usePositionCreateState } from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-position-create-state';
import { usePositionDraftHydration } from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-position-draft-hydration';

import { readDraft, writeDraft } from '../_lib/draft-storage';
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
};

export function CreatePositionForm({
  displayName,
  disableUnsavedGuard = false,
  availableThemes = [],
  availableChunks = [],
  forkSeed,
  injectedFen,
  injectedChunkIds,
}: Props = {}) {
  const router = useRouter();
  const t = useTranslations('practice.positionMemory.create');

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
    draftFields,
  } = usePositionCreateState({
    titlePrefix: 'Position',
    displayName,
    availableThemes,
    availableChunks,
    forkSeed,
    injectedFen,
    injectedChunkIds,
  });
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  // A rejected position has no text control to focus while the board tab
  // is showing, so it anchors on the position block instead.
  const submitError = useSubmitError<PositionFormField>((field) =>
    field === 'title' ? 'title' : board.activeTab === 'board' ? 'position-editor' : 'fen'
  );

  // Draft hydration is silent by design. The draft only exists to carry the
  // form's fields across the `/new → /new/preview` hop, so restoring it on a
  // "Back to edit" return is the expected, unremarkable behavior; no banner
  // is shown. Skipped when the form is seeded from a fork/injection — the
  // seed owns initial state and an unrelated leftover draft would silently
  // overwrite it. The draft is NOT cleared here — it is cleared only on a
  // successful create (see the preview step). Position-memory has no
  // side-to-move control, so the side is read back from the FEN.
  usePositionDraftHydration({
    read: readDraft,
    enabled: !seeded,
    apply: (draft) => {
      applyDraft(draft);
      board.setSideToMove(isBlackToMoveFromFen(draft.fen) ? 'b' : 'w');
    },
  });

  const isDirty = !submitted && fieldsChanged;

  const { isBlocking, confirm, cancel } = useUnsavedChanges({
    isDirty: disableUnsavedGuard ? false : isDirty,
  });

  function handleContinue() {
    submitError.clear();
    board.setPositionError(false);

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

    const ok = writeDraft({ version: 1, ...draftFields() });
    if (!ok) {
      setPending(false);
      submitError.report(null, t('draftWriteFailed'));
      return;
    }

    // flushSync ensures the re-render (isDirty → false) completes before
    // router.push triggers the navigation guard check — otherwise the
    // intentional push would fire the LocalizedUnsavedChangesDialog.
    flushSync(() => setSubmitted(true));
    router.push('/practice/position-memory/new/preview');
  }

  return (
    <>
      <div className="space-y-6">
        <PositionMemoryStepIndicator current="position" />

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

        {/*
         * Only `pending` disables this. Blocking the click on an invalid
         * position or an empty title would be silent about which of the
         * two is missing; `handleContinue` says so and moves focus there.
         */}
        <Button
          type="button"
          variant="primary"
          size="lg"
          fullWidth
          disabled={pending}
          onClick={handleContinue}
        >
          {t('continueToPreview')}
        </Button>
      </div>

      <LocalizedUnsavedChangesDialog open={isBlocking} onConfirm={confirm} onCancel={cancel} />
    </>
  );
}
