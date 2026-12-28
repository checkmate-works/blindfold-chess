'use client';

import type { ReactNode } from 'react';

import { Button, FormActionFooter } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import { EditableBoardSkeleton } from '@/app/[locale]/(public)/practice/(free-play)/_components/EditableBoardSkeleton';
import {
  type PositionDetailsInput,
  PositionEditorFields,
} from '@/app/[locale]/(public)/practice/(free-play)/_components/PositionEditorFields';

import { SideToMoveToggle } from '../../_components/SideToMoveToggle';
import { useEditableBoardLabels } from '../../_hooks/use-editable-board-labels';
import type { useFenBoardEditor } from '../../_hooks/use-fen-board-editor';
import { SideToMoveIndicator } from './SideToMoveIndicator';

type Props = {
  board: ReturnType<typeof useFenBoardEditor>;
  /** The title, description and tags: the edit flow asks for them here too. */
  details?: PositionDetailsInput;
  pending: boolean;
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
   * Why the position was refused (`useSubmitError.messageFor`). Drives the
   * highlight, the `aria-invalid` / `aria-describedby` pair, and the message
   * rendered directly under the control.
   */
  fenError: string | null;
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
 * The shared field body of the position step, used by both the create and edit
 * flows' position-step wrapper components: the board/FEN editor, with the
 * title, description and tags around it in the edit flow only. Continue is the
 * only exit; it is up to the caller to decide (via `onContinue`) whether
 * advancing needs a confirmation first (e.g. the position changed under
 * already-entered solution moves) since only the caller tracks that
 * carried-through state.
 *
 * Rendering lives in `PositionEditorFields`, shared with the position-memory
 * authoring form; this component adds what is specific to puzzles — the
 * side-to-move picker, the turn indicator, and the continue / cancel
 * actions — through that component's slots.
 */
export function PuzzlePositionFields({
  board,
  details,
  pending,
  onContinue,
  continueLabel,
  onCancel,
  cancelLabel,
  fenError,
  draftBar,
  continueDisabled = false,
  continueDescribedBy,
  afterContinue,
}: Props) {
  const t = useTranslations('practice.puzzle.create');
  const boardLabels = useEditableBoardLabels('practice.puzzle');

  return (
    <PositionEditorFields
      t={t}
      board={board}
      boardLabels={boardLabels}
      details={details}
      fenError={fenError}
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
         * position (or, in the edit flow, an empty title) would be silent
         * about what is missing; `onContinue` says so and moves focus there.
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
