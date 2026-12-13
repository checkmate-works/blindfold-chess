'use client';

import { type ReactNode, useCallback } from 'react';

import { Button, FormActionFooter } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
} from '@blindfold-chess/features/position-draft';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import { EditableBoardSkeleton } from '@/app/[locale]/(public)/practice/(free-play)/_components/EditableBoardSkeleton';
import { PositionEditorFields } from '@/app/[locale]/(public)/practice/(free-play)/_components/PositionEditorFields';

import { SideToMoveToggle } from '../../_components/SideToMoveToggle';
import { useEditableBoardLabels } from '../../_hooks/use-editable-board-labels';
import type { useFenBoardEditor } from '../../_hooks/use-fen-board-editor';
import type { useTagSelection } from '../../_hooks/use-tag-selection';
import type { PuzzlePositionField } from '../_lib/validate-puzzle-form';
import { SideToMoveIndicator } from './SideToMoveIndicator';

type Props = {
  board: ReturnType<typeof useFenBoardEditor>;
  tags: ReturnType<typeof useTagSelection>;
  title: string;
  onTitleChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  pending: boolean;
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
  onContinue: () => void;
  continueLabel: string;
  /**
   * Optional quiet "cancel" text link rendered below the continue button —
   * used by the edit flow to abandon editing and return to the detail page.
   * Omitted by the create flow, which has no detail page to return to.
   */
  onCancel?: () => void;
  cancelLabel?: string;
  /**
   * The submit gate's verdict per control (`useSubmitError.messageFor`).
   * Drives the highlight, the `aria-invalid` / `aria-describedby` pair,
   * and the message rendered directly under the control.
   */
  messageFor: (field: PuzzlePositionField) => string | null;
  /**
   * Rendered right above the continue button: the create flow's
   * server-draft controls. The edit flow has no server draft.
   */
  draftBar?: ReactNode;
  /**
   * Disable Continue for a reason this form cannot fix (the create flow's
   * draft whose fork source is gone). The reason belongs in
   * `afterContinue`, under an element with the id `continueDescribedBy`.
   */
  continueDisabled?: boolean;
  continueDescribedBy?: string;
  /** Rendered right below the continue button: why Continue did not go on. */
  afterContinue?: ReactNode;
};

/**
 * The shared field body of the position step — title, description, board/FEN
 * editor, and the tag picker — used by both the create and edit flows'
 * position-step wrapper components. Continue is the only exit; it is up to
 * the caller to decide (via `onContinue`) whether advancing needs a
 * confirmation first (e.g. the position changed under already-entered
 * solution moves) since only the caller tracks that carried-through state.
 *
 * Rendering lives in `PositionEditorFields`, shared with the position-memory
 * authoring form; this component adds what is specific to puzzles — the
 * side-to-move picker, the turn indicator, and the continue / cancel
 * actions — through that component's slots.
 */
export function PuzzlePositionFields({
  board,
  tags,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  pending,
  availableThemes,
  availableChunks,
  onContinue,
  continueLabel,
  onCancel,
  cancelLabel,
  messageFor,
  draftBar,
  continueDisabled = false,
  continueDescribedBy,
  afterContinue,
}: Props) {
  const t = useTranslations('practice.puzzle.create');
  const boardLabels = useEditableBoardLabels('practice.puzzle');

  // Text past the stored limits could never be saved: a draft save refuses
  // the whole payload, so one over-long paste would stop autosave for
  // everything else. The shared field body has no length props of its own,
  // so the limit is applied to each change here, which is what a native
  // `maxLength` does to typing and pasting alike.
  const handleTitleChange = useCallback(
    (value: string) => onTitleChange(value.slice(0, POSITION_TITLE_MAX_LENGTH)),
    [onTitleChange]
  );
  const handleDescriptionChange = useCallback(
    (value: string) => onDescriptionChange(value.slice(0, POSITION_DESCRIPTION_MAX_LENGTH)),
    [onDescriptionChange]
  );

  return (
    <PositionEditorFields
      t={t}
      board={board}
      boardLabels={boardLabels}
      tags={tags}
      title={title}
      onTitleChange={handleTitleChange}
      description={description}
      onDescriptionChange={handleDescriptionChange}
      pending={pending}
      availableThemes={availableThemes}
      availableChunks={availableChunks}
      titleError={messageFor('title')}
      fenError={messageFor('fen')}
      onFlip={board.handleFlip}
      boardSkeleton={<EditableBoardSkeleton />}
      boardToolbarStart={
        <SideToMoveToggle
          value={board.sideToMove}
          onChange={board.handleSideToMoveChange}
          labels={{ group: t('sideToMove'), white: t('sideWhite'), black: t('sideBlack') }}
        />
      }
      afterPositionEditor={
        board.turnIndicator && (
          <p className="text-sm text-muted-foreground text-center">
            <SideToMoveIndicator turn={board.turnIndicator} />
          </p>
        )
      }
    >
      <FormActionFooter
        cancel={onCancel ? { label: cancelLabel, onClick: onCancel, disabled: pending } : undefined}
      >
        {draftBar}
        {/*
         * Only `pending` and `continueDisabled` (a reason stated next to
         * the button) disable this. Blocking the click on an invalid
         * position or an empty title would be silent about which of the
         * two is missing; `onContinue` says so and moves focus there.
         */}
        <Button
          type="button"
          variant="primary"
          size="lg"
          fullWidth
          disabled={pending || continueDisabled}
          aria-describedby={continueDescribedBy}
          onClick={onContinue}
        >
          {continueLabel}
        </Button>
        {afterContinue}
      </FormActionFooter>
    </PositionEditorFields>
  );
}
