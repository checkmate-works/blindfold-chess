'use client';

import { type ReactNode, useEffect, useMemo, useState } from 'react';

import { useSubmitError } from '@/_hooks/useSubmitError';
import { useUnsavedChanges } from '@/_hooks/useUnsavedChanges';
import {
  Button,
  FormActionFooter,
  FormErrorBanner,
  LocalizedUnsavedChangesDialog,
} from '@/app/_components';
import { useRouter } from '@/i18n/routing';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import { isBlackToMoveFromFen } from '@blindfold-chess/features/chess-core/fen';
import { flushSync } from 'react-dom';
import { HiChevronRight } from 'react-icons/hi2';

import type { PositionTagBundle } from '@/lib/positions/tag-loader';

import { ListSection } from '@/app/[locale]/_components/AppList';
import { FOCUS_RING_CLASSES } from '@/app/[locale]/_lib/link-classes';

import { TagPicker } from '../../_components/TagPicker';
import { TitleDescriptionFields } from '../../_components/TitleDescriptionFields';
import { usePositionDraftHydration } from '../../_hooks/use-position-draft-hydration';
import { useTagPickerLabels } from '../../_hooks/use-tag-picker-labels';
import { useTagSelection } from '../../_hooks/use-tag-selection';
import { readSideToMove } from '../../_lib/fen-utils';
import { resolveOptionsByIds } from '../../_lib/resolve-options';
import { updatePuzzle } from '../_actions/updatePuzzle';
import { draftToSolutionMoves } from '../_lib/draft-to-solution-moves';
import type { PuzzleEditDraftV1 } from '../_lib/edit-draft-storage';
import { clearEditDraft, readEditDraft, writeEditDraft } from '../_lib/edit-draft-storage';
import { stringArraysEqual } from '../_lib/string-arrays-equal';
import { PuzzleSolutionReplay } from './PuzzleSolutionReplay';

type Props = {
  positionId: string;
  initial: {
    title: string;
    description: string | null;
    fen: string;
    solutionMoves: Array<{ san: string; note: string | null }>;
  } & PositionTagBundle;
  available: PositionTagBundle;
};

/** What this form shows of the position and the solution but does not edit. */
type PuzzleParts = Pick<
  PuzzleEditDraftV1,
  'fen' | 'moves' | 'notes' | 'activeTab' | 'sideToMove' | 'flipped'
>;

/** The row that leads to the solution, where a missing solution is reported. */
const SOLUTION_ROW_ID = 'edit-solution';

/**
 * Editing a published puzzle: the title, description and tags, and Save.
 *
 * Most edits touch only the title or the description, so they are the first
 * thing here and nothing else has to be walked through. The position and the
 * solution each have a page of their own (`edit/position`, `edit/solution`)
 * that changes that one thing and comes back. The mobile app's
 * `EditProblemScreen` is laid out the same way.
 *
 * Those pages do not save: a new position saved by itself could leave a
 * published solution that cannot be played from it. They hand their change
 * back through the edit draft in sessionStorage, and this form saves
 * everything at once.
 */
export function EditPuzzleForm({ positionId, initial, available }: Props) {
  const router = useRouter();
  const t = useTranslations('practice.puzzle.edit');
  // The field labels and messages are the create flow's.
  const tCreate = useTranslations('practice.puzzle.create');
  const tPreview = useTranslations('practice.puzzle.preview');
  const tagPickerLabels = useTagPickerLabels();

  const detailPath = `/practice/puzzle/${positionId}`;
  const initialDescription = initial.description ?? '';

  const [stored] = useState<PuzzleParts>(() => ({
    fen: initial.fen,
    moves: initial.solutionMoves.map((m) => m.san),
    notes: initial.solutionMoves.map((m) => m.note ?? ''),
    activeTab: 'board',
    sideToMove: readSideToMove(initial.fen),
    flipped: isBlackToMoveFromFen(initial.fen),
  }));
  const [parts, setParts] = useState(stored);
  const [title, setTitle] = useState(initial.title);
  const [description, setDescription] = useState(initialDescription);
  const tags = useTagSelection({ initialThemes: initial.themes, initialChunks: initial.chunks });
  const [pending, setPending] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const submitError = useSubmitError<'title' | 'solution'>((field) =>
    field === 'title' ? 'title' : SOLUTION_ROW_ID
  );

  const { ready } = usePositionDraftHydration<PuzzleEditDraftV1>({
    read: () => readEditDraft(positionId),
    apply: (draft) => {
      const { fen, moves, notes, activeTab, sideToMove, flipped } = draft;
      setParts({ fen, moves, notes, activeTab, sideToMove, flipped });
      setTitle(draft.title);
      setDescription(draft.description);
      // The puzzle's own tags are looked up too: one that is no longer
      // offered would otherwise be missing here, and read as removed.
      tags.setSelectedThemes(
        resolveOptionsByIds(draft.themeIds, [...available.themes, ...initial.themes])
      );
      tags.setSelectedChunks(
        resolveOptionsByIds(draft.chunkIds, [...available.chunks, ...initial.chunks])
      );
    },
  });

  const changed =
    title !== initial.title ||
    description !== initialDescription ||
    parts.fen !== stored.fen ||
    !stringArraysEqual(parts.moves, stored.moves) ||
    !stringArraysEqual(parts.notes, stored.notes) ||
    tags.changed;

  // A draft that says what is published already is no edit in progress. Kept,
  // it would bring these values back as changes once the puzzle has been
  // edited somewhere else.
  useEffect(() => {
    if (ready && !changed) clearEditDraft(positionId);
  }, [ready, changed, positionId]);

  const { isBlocking, confirm, cancel } = useUnsavedChanges({ isDirty: changed && !submitted });

  const solutionMoves = useMemo(
    () => draftToSolutionMoves({ moves: parts.moves, notes: parts.notes }),
    [parts.moves, parts.notes]
  );
  const solutionMissing = parts.moves.length === 0;

  /** `flushSync` relaxes the unsaved-changes guard before our own push fires. */
  function leave(path: string) {
    flushSync(() => setSubmitted(true));
    router.push(path);
  }

  function openPart(part: 'position' | 'solution') {
    submitError.clear();
    const written = writeEditDraft(positionId, {
      version: 1,
      ...parts,
      title,
      description,
      themeIds: tags.themeIds,
      chunkIds: tags.chunkIds,
    });
    if (!written) {
      submitError.report(null, tCreate('draftWriteFailed'));
      return;
    }
    leave(`${detailPath}/edit/${part}`);
  }

  async function handleSubmit(e: React.SubmitEvent) {
    e.preventDefault();
    // Enter in the title submits even while the button is disabled.
    if (pending || !changed) return;
    submitError.clear();

    if (title.trim() === '') {
      submitError.report('title', tCreate('titleRequired'));
      return;
    }
    if (solutionMissing) {
      submitError.report('solution', tCreate('solutionRequired'));
      return;
    }

    setPending(true);
    try {
      const result = await updatePuzzle({
        id: positionId,
        fen: parts.fen,
        title,
        description: description || null,
        solutionMoves,
        // A list that is sent replaces the stored one. Left out when the
        // author did not touch it, so that a tag added meanwhile (an accepted
        // suggestion) is not taken off by an edit to the title.
        ...(tags.themesChanged && { themeIds: tags.themeIds }),
        ...(tags.chunksChanged && { chunkIds: tags.chunkIds }),
      });
      if ('error' in result) {
        submitError.report(null, result.error);
        return;
      }
      clearEditDraft(positionId);
      leave(`${detailPath}?toast=puzzle_updated`);
    } catch {
      submitError.report(null, t('saveError'));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {/* `noValidate`: the browser's own bubble on `required` would fire first,
          in the browser's locale rather than the app's. */}
      <form onSubmit={(e) => void handleSubmit(e)} noValidate className="space-y-6">
        <FormErrorBanner ref={submitError.summaryRef} message={submitError.formMessage} />

        <TitleDescriptionFields
          t={tCreate}
          title={title}
          onTitleChange={setTitle}
          titleError={submitError.messageFor('title')}
          description={description}
          onDescriptionChange={setDescription}
          disabled={pending}
        />

        <TagPicker
          selectedThemes={tags.selectedThemes}
          selectedChunks={tags.selectedChunks}
          availableThemes={available.themes}
          availableChunks={available.chunks}
          disabled={pending}
          onChange={tags.handleTagChange}
          labels={tagPickerLabels}
        />

        <ListSection>
          <PartRow
            id="edit-position"
            title={t('position')}
            disabled={pending}
            onClick={() => openPart('position')}
          />
          <PartRow
            id={SOLUTION_ROW_ID}
            title={t('solution')}
            subtitle={
              solutionMissing ? (
                <span className="text-destructive">{tCreate('solutionRequired')}</span>
              ) : (
                tPreview('moveCount', { count: parts.moves.length })
              )
            }
            disabled={pending}
            onClick={() => openPart('solution')}
          />
        </ListSection>

        <PuzzleSolutionReplay
          fen={parts.fen}
          solutionMoves={solutionMoves}
          showSectionTitle={false}
        />

        <FormActionFooter
          cancel={{
            label: tCreate('cancel'),
            onClick: () => router.push(detailPath),
            disabled: pending,
          }}
        >
          <Button
            type="submit"
            variant="primary"
            size="lg"
            fullWidth
            disabled={pending || !changed}
          >
            {pending ? t('submitting') : t('submit')}
          </Button>
        </FormActionFooter>
      </form>

      <LocalizedUnsavedChangesDialog
        open={isBlocking}
        onConfirm={() => {
          // Discarded for good: the next visit starts from what is published.
          clearEditDraft(positionId);
          confirm();
        }}
        onCancel={cancel}
      />
    </>
  );
}

/**
 * A row of `AppList`'s `ListSection` that leads to one part of the puzzle. A
 * button and not that list's link: what is on screen has to be in the edit
 * draft before the page changes.
 */
function PartRow({
  id,
  title,
  subtitle,
  disabled,
  onClick,
}: {
  id: string;
  title: string;
  subtitle?: ReactNode;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <li>
      <button
        id={id}
        type="button"
        disabled={disabled}
        onClick={onClick}
        className={`flex min-h-13 w-full items-center gap-3 px-4 py-3.5 text-left transition-colors hover:bg-muted disabled:opacity-50 ${FOCUS_RING_CLASSES}`}
      >
        <span className="min-w-0 flex-1 space-y-0.5">
          <span className="block text-[15px] font-semibold text-foreground">{title}</span>
          {subtitle && <span className="block text-[13px] text-muted-foreground">{subtitle}</span>}
        </span>
        <HiChevronRight aria-hidden="true" className="size-4 shrink-0 text-foreground/40" />
      </button>
    </li>
  );
}
