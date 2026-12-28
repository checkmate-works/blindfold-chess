'use client';

import { useCallback } from 'react';

import { BoardFrame, BoardSkeleton } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';

import {
  type PositionDetailsInput,
  PositionEditorFields,
} from '@/app/[locale]/(public)/practice/(free-play)/_components/PositionEditorFields';
import type { useFenBoardEditor } from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-fen-board-editor';

import { useEditableBoardLabels } from '../../_hooks/use-editable-board-labels';

type Props = {
  board: ReturnType<typeof useFenBoardEditor>;
  /** The title, description and tags: the edit form asks for them here too. */
  details?: PositionDetailsInput;
  /**
   * Why the position was refused (`useSubmitError.messageFor`). Drives the
   * highlight, the `aria-invalid` / `aria-describedby` pair, and the message
   * rendered directly under the control.
   */
  fenError: string | null;
};

/**
 * The shared field body of the create flow's position step and the edit
 * form: the board/FEN editor, with the title, description and tags around it
 * in the edit form only. Each adds its own banners and buttons. All strings come from the `practice.positionMemory.create`
 * namespace, which both forms reuse.
 *
 * Rendering lives in `PositionEditorFields`, shared with the puzzle
 * authoring form; this component only binds it to this feature's messages
 * and flip semantics.
 */
export function PositionFormFields({ board, details, fenError }: Props) {
  const t = useTranslations('practice.positionMemory.create');

  const boardLabels = useEditableBoardLabels('practice.positionMemory');

  // Position-memory has no separate "side to move" control — the FEN's active
  // color IS the persisted board orientation (isBlackToMoveFromFen drives the
  // flip on every downstream surface: the detail peek board, the memorize
  // screen, and the recreate screen). So the flip button must rewrite the
  // FEN's side-to-move, not merely toggle the visual orientation; otherwise the
  // chosen viewpoint is discarded on save and the session always renders
  // white-at-bottom.
  const handleFlip = useCallback(() => {
    const nextFlipped = !board.flipped;
    board.handleSideToMoveChange(nextFlipped ? 'b' : 'w');
    board.setFlipped(nextFlipped);
  }, [board]);

  return (
    <PositionEditorFields
      t={t}
      board={board}
      boardLabels={boardLabels}
      details={details}
      fenError={fenError}
      onFlip={handleFlip}
      boardSkeleton={
        <BoardFrame>
          <BoardSkeleton />
        </BoardFrame>
      }
    />
  );
}
