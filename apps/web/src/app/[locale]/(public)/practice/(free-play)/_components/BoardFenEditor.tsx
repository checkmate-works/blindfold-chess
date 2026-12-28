'use client';

import type { ReactNode } from 'react';

import { FieldError, FlipBoardButton, fieldBorderClass, fieldErrorProps } from '@/app/_components';
import { STARTING_FEN, isBoardEmpty } from '@blindfold-chess/features/chess-core/fen';

import type { BoardAnnotations } from '@/lib/board-annotations/types';

import { useGamePreferences } from '@/app/[locale]/_contexts/GamePreferencesContext';

import type { useFenBoardEditor } from '../_hooks/use-fen-board-editor';
import { BoardFenTabs } from './BoardFenTabs';
import { BoardTools, type ClearBoardLabels } from './BoardTools';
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
    clearBoard: ClearBoardLabels;
    /** Names "Starting position"; without it the button is not offered. */
    loadStart?: { label: string; shortLabel: string; disabledReason: string };
  };
  /** The submit gate's verdict for the position, already resolved. */
  fenError: string | null;
  onFlip: () => void;
  /** Rendered in place of the board until game preferences have loaded. */
  boardSkeleton: ReactNode;
  /** A visible title above the tabs. */
  heading?: ReactNode;
  /** The side-to-move switch, drawn over the board's tools. */
  sideToMove?: ReactNode;
  /** Help under the FEN field. */
  fenHint?: string;
  annotations?: BoardAnnotations;
  onAnnotationsChange?: (next: BoardAnnotations) => void;
};

/**
 * Entering a position, by placing pieces or by typing a FEN: the two tabs,
 * the side to move, the tools and the board, the FEN field, and the error
 * under whichever is showing. The order is the app's (`PositionSetupFields`):
 * what the author decides first, and what fills or empties the board, come
 * before the board, which takes up a whole phone screen. The position-memory,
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
  sideToMove,
  fenHint,
  annotations,
  onAnnotationsChange,
}: Props) {
  const { preferences, isLoaded } = useGamePreferences();

  // `id` + `tabIndex` make the whole position block a focus target: a
  // rejected position has no text input to focus while the board tab is
  // active. See `useSubmitError`.
  return (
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
          {sideToMove}
          <div className="flex items-center justify-between gap-2 mb-2">
            <BoardTools
              boardEmpty={isBoardEmpty(board.boardFen)}
              onClear={board.handleClearBoard}
              clearLabels={labels.clearBoard}
              loadStart={labels.loadStart && { ...labels.loadStart, onLoad: board.handleLoadStart }}
            />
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
            <p id={ids.positionError} role="alert" className="text-sm text-destructive text-center">
              {fenError ?? labels.positionInvalid}
            </p>
          )}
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
  );
}
