'use client';

import type { ReactNode } from 'react';

import type { ClientTranslator } from '@/i18n/translator';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import type { useFenBoardEditor } from '../_hooks/use-fen-board-editor';
import { useTagPickerLabels } from '../_hooks/use-tag-picker-labels';
import type { useTagSelection } from '../_hooks/use-tag-selection';
import { BoardFenEditor } from './BoardFenEditor';
import type { EditableChessBoardLabels } from './EditableChessBoard';
import { TagPicker } from './TagPicker';
import { TitleDescriptionFields } from './TitleDescriptionFields';

/**
 * What an edit form asks for on the same page as the position. A create flow
 * leaves it out: it asks for these on its last step, `CreateDetailsForm`.
 */
export type PositionDetailsInput = {
  title: string;
  onTitleChange: (value: string) => void;
  /** Why the title was refused, already resolved. */
  titleError: string | null;
  description: string;
  onDescriptionChange: (value: string) => void;
  tags: ReturnType<typeof useTagSelection>;
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
  pending: boolean;
};

type Props = {
  /**
   * The feature's own `…create` namespace translator. Position-memory and
   * puzzle keep separate message trees, but both spell these keys the same
   * way (`titleLabel`, `tabBoard`, `clearBoardConfirmTitle`, …), so the
   * shared body can read them without owning either namespace.
   */
  t: ClientTranslator;
  board: ReturnType<typeof useFenBoardEditor>;
  boardLabels: EditableChessBoardLabels;
  /** The title, description and tags; edit forms only. */
  details?: PositionDetailsInput;
  /** The submit gate's verdict for the position, already resolved. */
  fenError: string | null;
  /**
   * What the flip button does. Puzzle only re-orients the view; position-
   * memory also rewrites the FEN's side-to-move, because there the active
   * color IS the persisted orientation.
   */
  onFlip: () => void;
  /** Rendered in place of the board until game preferences have loaded. */
  boardSkeleton: ReactNode;
  /** Slot at the start of the board toolbar (puzzle's side-to-move picker). */
  boardToolbarStart?: ReactNode;
  /** Slot right after the position editor (puzzle's turn indicator). */
  afterPositionEditor?: ReactNode;
  /** Slot at the end of the form (puzzle's continue / cancel actions). */
  children?: ReactNode;
};

/**
 * The field body shared by the position-memory and puzzle authoring forms:
 * the board/FEN editor with its "clear board" confirmation, and, in the edit
 * forms, the title and description above it and the tag picker below.
 *
 * Both features render the same controls with the same accessibility wiring;
 * what differs is bounded and passed in as slots (`boardToolbarStart`,
 * `afterPositionEditor`, `children`) plus the flip behaviour. The position
 * itself is entered through `BoardFenEditor`, which the chunk form uses too.
 */
export function PositionEditorFields({
  t,
  board,
  boardLabels,
  details,
  fenError,
  onFlip,
  boardSkeleton,
  boardToolbarStart,
  afterPositionEditor,
  children,
}: Props) {
  const tagPickerLabels = useTagPickerLabels();

  return (
    <>
      {details && (
        <TitleDescriptionFields
          t={t}
          title={details.title}
          onTitleChange={details.onTitleChange}
          titleError={details.titleError}
          description={details.description}
          onDescriptionChange={details.onDescriptionChange}
        />
      )}

      <BoardFenEditor
        board={board}
        ids={{
          editor: 'position-editor',
          positionError: 'position-error',
          fen: 'fen',
          fenError: 'fen-error',
        }}
        labels={{
          group: t('tabBoard'),
          tabBoard: t('tabBoard'),
          tabFen: t('tabFen'),
          flipBoard: t('flipBoard'),
          positionInvalid: t('positionInvalid'),
          fen: t('fenLabel'),
          fenInvalid: t('fenInvalid'),
          clearBoard: t('clearBoard'),
          clearConfirmTitle: t('clearBoardConfirmTitle'),
          clearConfirmMessage: t('clearBoardConfirmMessage'),
          clearConfirm: t('clearBoardConfirmConfirm'),
          clearCancel: t('clearBoardConfirmCancel'),
        }}
        fenError={fenError}
        boardLabels={boardLabels}
        onFlip={onFlip}
        boardSkeleton={boardSkeleton}
        toolbarStart={boardToolbarStart}
      />

      {afterPositionEditor}

      {details && (
        <TagPicker
          selectedThemes={details.tags.selectedThemes}
          selectedChunks={details.tags.selectedChunks}
          availableThemes={details.availableThemes}
          availableChunks={details.availableChunks}
          disabled={details.pending}
          onChange={details.tags.handleTagChange}
          labels={tagPickerLabels}
        />
      )}

      {children}
    </>
  );
}
