'use client';

import { useCallback } from 'react';

import { BoardFrame, BoardSkeleton } from '@/app/_components';
import { useSafeTranslations as useTranslations } from '@/i18n/use-safe-translations';
import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
} from '@blindfold-chess/features/position-draft';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import { PositionEditorFields } from '@/app/[locale]/(public)/practice/(free-play)/_components/PositionEditorFields';
import type { useFenBoardEditor } from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-fen-board-editor';
import type { useTagSelection } from '@/app/[locale]/(public)/practice/(free-play)/_hooks/use-tag-selection';

import { useEditableBoardLabels } from '../../_hooks/use-editable-board-labels';
import type { PositionFormField } from '../_lib/position-form-validation';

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
  /**
   * The submit gate's verdict per control (`useSubmitError.messageFor`).
   * Drives the highlight, the `aria-invalid` / `aria-describedby` pair,
   * and the message rendered directly under the control.
   */
  messageFor: (field: PositionFormField) => string | null;
};

/**
 * The shared field body of the create and edit position-memory forms —
 * title, description, board/FEN editor, and the tag picker. Both forms
 * wrap this in their own `<form>` with form-specific banners and submit
 * button. All strings come from the `practice.positionMemory.create`
 * namespace, which both forms reuse.
 *
 * Rendering lives in `PositionEditorFields`, shared with the puzzle
 * authoring form; this component only binds it to this feature's messages
 * and flip semantics.
 */
export function PositionFormFields({
  board,
  tags,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  pending,
  availableThemes,
  availableChunks,
  messageFor,
}: Props) {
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

  // Text past the stored limits could never be saved: a draft save refuses
  // the whole payload, so one over-long paste would stop autosave for
  // everything else. The field body has no length props of its own, so the
  // limit is applied to each change here, which is what a native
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
      onFlip={handleFlip}
      boardSkeleton={
        <BoardFrame>
          <BoardSkeleton />
        </BoardFrame>
      }
    />
  );
}
