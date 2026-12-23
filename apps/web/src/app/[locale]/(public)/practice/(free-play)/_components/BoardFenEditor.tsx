'use client';

import { type ReactNode, useState } from 'react';

import { FieldError, FlipBoardButton, fieldBorderClass, fieldErrorProps } from '@/app/_components';
import { STARTING_FEN } from '@blindfold-chess/features/chess-core/fen';

import type { BoardAnnotations } from '@/lib/board-annotations/types';

import { ConfirmationModal } from '@/app/[locale]/_components/ConfirmationModal';
import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

import type { useFenBoardEditor } from '../_hooks/use-fen-board-editor';
import { BoardFenTabs } from './BoardFenTabs';
import type { EditableChessBoardLabels } from './EditableChessBoard';
import { EditableChessBoard } from './EditableChessBoard';

type Props = {
  board: ReturnType<typeof useFenBoardEditor>;
  boardLabels: EditableChessBoardLabels;
  /** The element ids, which the form's submit gate moves focus to. */
  ids: { editor: string; positionError: string; fen: string; fenError: string };
  labels: {
    /** The accessible name of the whole block. */
    group: string;
    tabBoard: string;
    tabFen: string;
    flipBoard: string;
    positionInvalid: string;
    fen: string;
    fenInvalid: string;
    clearBoard: string;
    clearConfirmTitle: string;
    clearConfirmMessage: string;
    clearConfirm: string;
    clearCancel: string;
  };
  /** The submit gate's verdict for the position, already resolved. */
  fenError: string | null;
  onFlip: () => void;
  /** Rendered in place of the board until game preferences have loaded. */
  boardSkeleton: ReactNode;
  /** A visible title above the tabs. */
  heading?: ReactNode;
  /** Slot at the start of the board toolbar (a side-to-move picker). */
  toolbarStart?: ReactNode;
  /** Help under the FEN field. */
  fenHint?: string;
  annotations?: BoardAnnotations;
  onAnnotationsChange?: (next: BoardAnnotations) => void;
};

/**
 * Entering a position, by placing pieces or by typing a FEN: the two tabs,
 * the board with its toolbar and its "clear board" confirmation, the FEN
 * field, and the error under whichever is showing. The position-memory,
 * puzzle and chunk forms use it and pass in their own copy and element ids.
 * One copy of the wiring matters because the `id` / `aria-describedby` /
 * `role="group"` relationships break in a way no visual check catches.
 */
export function BoardFenEditor({
  board,
  boardLabels,
  ids,
  labels,
  fenError,
  onFlip,
  boardSkeleton,
  heading,
  toolbarStart,
  fenHint,
  annotations,
  onAnnotationsChange,
}: Props) {
  const { preferences, isLoaded } = useGamePreferences();
  const [clearBoardOpen, setClearBoardOpen] = useState(false);

  return (
    <>
      {/*
       * `id` + `tabIndex` make the whole position block a focus target: a
       * rejected position has no text input to focus while the board tab
       * is active. See `useSubmitError`.
       */}
      <div
        id={ids.editor}
        tabIndex={-1}
        role="group"
        aria-label={labels.group}
        aria-describedby={fenError && board.activeTab === 'board' ? ids.positionError : undefined}
        className="space-y-6"
      >
        <div>
          {heading}
          <BoardFenTabs
            activeTab={board.activeTab}
            onTabChange={board.setActiveTab}
            boardLabel={labels.tabBoard}
            fenLabel={labels.tabFen}
          />
        </div>

        {board.activeTab === 'board' && (
          <>
            <div className="flex items-center justify-between gap-2 mb-2">
              {/* Keeps the flip button hard right when there is no start slot. */}
              {toolbarStart ?? <span />}
              <FlipBoardButton onClick={onFlip} title={labels.flipBoard} />
            </div>
            {!isLoaded ? (
              boardSkeleton
            ) : (
              <EditableChessBoard
                fen={board.boardFen}
                onFenChange={board.handleBoardChange}
                labels={boardLabels}
                editable={true}
                flipped={board.flipped}
                showCoordinates={true}
                boardTheme={preferences.boardTheme}
                annotations={annotations}
                onAnnotationsChange={onAnnotationsChange}
              />
            )}

            {/*
             * `fenError` is the submit gate's verdict (covers "no position
             * placed at all"); `positionError` is the board editor's own
             * live complaint. Either renders here, right under the board
             * that has to change.
             */}
            {(fenError || board.positionError) && (
              <p
                id={ids.positionError}
                role="alert"
                className="text-sm text-destructive text-center"
              >
                {fenError ?? labels.positionInvalid}
              </p>
            )}

            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => setClearBoardOpen(true)}
                className="px-3 py-1 text-sm rounded border border-border text-muted-foreground hover:bg-muted transition-colors"
              >
                {labels.clearBoard}
              </button>
            </div>
          </>
        )}

        {board.activeTab === 'fen' && (
          <div>
            <label htmlFor={ids.fen} className="block text-sm font-medium mb-1">
              {labels.fen}
            </label>
            <textarea
              id={ids.fen}
              value={board.fenInput}
              onChange={board.handleFenInputChange}
              placeholder={STARTING_FEN}
              rows={2}
              className={`w-full px-3 py-2 rounded border bg-card text-foreground text-sm font-mono ${fieldBorderClass(fenError)}`}
              {...fieldErrorProps(ids.fenError, fenError)}
            />
            {fenHint && <p className="text-xs text-muted-foreground mt-1">{fenHint}</p>}
            <FieldError
              id={ids.fenError}
              message={
                fenError ??
                (board.fenInput.trim() !== '' && !board.isFenValid ? labels.fenInvalid : null)
              }
            />
          </div>
        )}
      </div>

      <ConfirmationModal
        isOpen={clearBoardOpen}
        title={labels.clearConfirmTitle}
        message={labels.clearConfirmMessage}
        confirmText={labels.clearConfirm}
        cancelText={labels.clearCancel}
        confirmVariant="danger"
        onConfirm={() => {
          setClearBoardOpen(false);
          board.handleClearBoard();
        }}
        onCancel={() => setClearBoardOpen(false)}
      />
    </>
  );
}
