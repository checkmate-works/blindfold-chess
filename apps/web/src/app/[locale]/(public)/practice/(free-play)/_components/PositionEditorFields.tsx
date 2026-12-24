'use client';

import type { ReactNode } from 'react';

import { FieldError, fieldBorderClass, fieldErrorProps } from '@/app/_components';
import type { ClientTranslator } from '@/i18n/translator';
import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
} from '@blindfold-chess/features/position-draft';

import type { ChunkOption } from '@/lib/chunks/types';
import type { ThemeOption } from '@/lib/themes/types';

import type { useFenBoardEditor } from '../_hooks/use-fen-board-editor';
import { useTagPickerLabels } from '../_hooks/use-tag-picker-labels';
import type { useTagSelection } from '../_hooks/use-tag-selection';
import { BoardFenEditor } from './BoardFenEditor';
import type { EditableChessBoardLabels } from './EditableChessBoard';
import { TagPicker } from './TagPicker';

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
  tags: ReturnType<typeof useTagSelection>;
  title: string;
  onTitleChange: (value: string) => void;
  description: string;
  onDescriptionChange: (value: string) => void;
  pending: boolean;
  availableThemes: ThemeOption[];
  availableChunks: ChunkOption[];
  /** The submit gate's verdict for the title control, already resolved. */
  titleError: string | null;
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
  /** Slot between the position editor and the tag picker (puzzle's turn indicator). */
  afterPositionEditor?: ReactNode;
  /** Slot after the tag picker (puzzle's continue / cancel actions). */
  children?: ReactNode;
};

/**
 * The field body shared by the position-memory and puzzle authoring forms —
 * title, description, the board/FEN editor with its "clear board"
 * confirmation, and the tag picker.
 *
 * Both features render the same controls with the same accessibility wiring;
 * what differs is bounded and passed in as slots (`boardToolbarStart`,
 * `afterPositionEditor`, `children`) plus the flip behaviour. The position
 * itself is entered through `BoardFenEditor`, which the chunk form uses too.
 *
 * The title and description are cut to their stored limits on each change: a
 * draft save refuses the whole payload over one over-long field, so a single
 * long paste would otherwise stop autosave for everything else.
 */
export function PositionEditorFields({
  t,
  board,
  boardLabels,
  tags,
  title,
  onTitleChange,
  description,
  onDescriptionChange,
  pending,
  availableThemes,
  availableChunks,
  titleError,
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
      <div>
        <label htmlFor="title" className="block text-sm font-medium mb-1">
          {t('titleLabel')} <span className="text-destructive">*</span>
        </label>
        <input
          id="title"
          type="text"
          value={title}
          onChange={(e) => onTitleChange(e.target.value.slice(0, POSITION_TITLE_MAX_LENGTH))}
          className={`w-full px-3 py-2 rounded border bg-card text-foreground ${fieldBorderClass(titleError)}`}
          required
          {...fieldErrorProps('title-error', titleError)}
        />
        <FieldError id="title-error" message={titleError} />
      </div>

      <div>
        <label htmlFor="description" className="block text-sm font-medium mb-1">
          {t('descriptionLabel')}
        </label>
        <textarea
          id="description"
          value={description}
          onChange={(e) =>
            onDescriptionChange(e.target.value.slice(0, POSITION_DESCRIPTION_MAX_LENGTH))
          }
          rows={4}
          className="w-full px-3 py-2 rounded border border-border bg-card text-foreground"
        />
      </div>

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

      <TagPicker
        selectedThemes={tags.selectedThemes}
        selectedChunks={tags.selectedChunks}
        availableThemes={availableThemes}
        availableChunks={availableChunks}
        disabled={pending}
        onChange={tags.handleTagChange}
        labels={tagPickerLabels}
      />

      {children}
    </>
  );
}
