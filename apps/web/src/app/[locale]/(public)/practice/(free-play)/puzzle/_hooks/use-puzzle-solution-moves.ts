'use client';

import { useCallback, useMemo, useState } from 'react';

import {
  executeMove,
  formatMovesToPgn,
  getTurnFromFen,
  replayMoves,
  validateFen,
} from '@blindfold-chess/features/chess-core';
import type { FormattedPgnMove } from '@blindfold-chess/features/chess-core';
import { solutionLineEnd } from '@blindfold-chess/features/puzzle';
import type { AlgebraicNotation } from '@blindfold-chess/types';

import type { MoveSquares } from '@/lib/board/move-squares';

import { parseFenMeta } from '@/app/[locale]/(public)/games/play/_lib/fen-utils';

import type { SideToMove } from '../../_lib/board-editor-constants';
import type { LineEndedLabels } from './use-line-ended-labels';

export type PuzzleSolutionMovesOptions = {
  /** Validated starting FEN. Empty string while the board is invalid. */
  baseFen: string;
  lineEndedLabels: LineEndedLabels;
};

type SolutionPosition = {
  fen: string;
  /** The move that produced this position, for the board's last-move
   * highlight. `null` at ply 0 (the starting position). */
  lastMove: MoveSquares | null;
};

export function usePuzzleSolutionMoves({ baseFen, lineEndedLabels }: PuzzleSolutionMovesOptions) {
  const [moves, setMoves] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [solutionError, setSolutionError] = useState<string | null>(null);
  // Which ply of the entered line the board displays. `null` follows the
  // tip, so a newly added move is shown without any bookkeeping; a number
  // is an explicit history position picked via the navigation controls.
  const [viewPly, setViewPly] = useState<number | null>(null);

  // Board position at each ply; index 0 is the start, in the author's own
  // spelling of the FEN. `replayMoves` stops at the last good position, which
  // matters only if a move somehow got stored without going through
  // handleMoveSubmit (which validates first). It throws on a FEN that is no
  // position, which a server draft may hold: such a line is its start alone.
  const positions = useMemo<SolutionPosition[]>(() => {
    const start: SolutionPosition = { fen: baseFen, lastMove: null };
    if (!validateFen(baseFen)) return [start];
    const [, ...played] = replayMoves(moves, baseFen);
    return [start, ...played.map(({ fen, lastMove }) => ({ fen, lastMove: lastMove ?? null }))];
  }, [baseFen, moves]);

  /** FEN at the tip of the line — validation/persistence always use this,
   * regardless of which ply the board is browsing. */
  const currentFen = baseFen ? positions[positions.length - 1]!.fen : '';

  const maxPly = positions.length - 1;
  const viewedPly = viewPly === null ? maxPly : Math.min(viewPly, maxPly);
  const isViewingHistory = viewedPly < maxPly;
  const viewedFen = baseFen ? positions[viewedPly]!.fen : '';
  const viewedLastMove = positions[viewedPly]!.lastMove;

  /** Jump the board to a ply of the line. The tip is stored as `null` so
   * the view keeps following newly added moves afterwards. */
  const goToPly = useCallback(
    (ply: number) => setViewPly(ply >= maxPly ? null : Math.max(0, ply)),
    [maxPly]
  );

  // Numbered move pairs for the horizontal move list, honoring a black-to-
  // move start and the FEN's fullmove counter (same as the game screen).
  const formattedPgn = useMemo<FormattedPgnMove[]>(() => {
    if (!baseFen || moves.length === 0) return [];
    const { startsAsBlack, startMoveNumber } = parseFenMeta(baseFen);
    return formatMovesToPgn(moves, startsAsBlack, startMoveNumber);
  }, [baseFen, moves]);

  // Once the line has ended (checkmate, stalemate, the longest solution) no
  // further move is addable, and this says why. Undoing the last move
  // (handleRemoveLast) recomputes `currentFen` and this goes back to `null`
  // on its own; no extra state.
  const lineEndedMessage = useMemo(() => {
    const end = solutionLineEnd(currentFen, moves.length);
    return end === 'open' ? null : lineEndedLabels[end];
  }, [currentFen, moves.length, lineEndedLabels]);

  const firstTurn: SideToMove = useMemo(() => {
    if (!baseFen) return 'w';
    try {
      return getTurnFromFen(baseFen) as SideToMove;
    } catch {
      return 'w';
    }
  }, [baseFen]);

  // The side about to play at the *current* position, not the puzzle's
  // starting side (which would freeze after the first move).
  const currentTurn: SideToMove = useMemo(() => {
    if (!currentFen) return firstTurn;
    try {
      return getTurnFromFen(currentFen) as SideToMove;
    } catch {
      return firstTurn;
    }
  }, [currentFen, firstTurn]);

  /** Appends a move played on the board or picked from the engine's
   * candidates. Both offer only moves legal at the tip, so one that is not
   * is ignored without a message. */
  const handleMoveSubmit = useCallback(
    (move: AlgebraicNotation) => {
      if (!baseFen || lineEndedMessage !== null) return;
      const r = executeMove(currentFen, move);
      if (!r) return;
      setMoves((prev) => [...prev, r.moveResult.san]);
      setNotes((prev) => [...prev, '']);
      setSolutionError(null);
      setViewPly(null);
    },
    [baseFen, currentFen, lineEndedMessage]
  );

  function handleRemoveLast() {
    setMoves((prev) => prev.slice(0, -1));
    setNotes((prev) => prev.slice(0, -1));
    setSolutionError(null);
    // Snap the view back to the (new) tip — removal always acts on the
    // line's end, even while an earlier ply is being browsed.
    setViewPly(null);
  }

  function handleNoteChange(index: number, value: string) {
    setNotes((prev) => {
      const next = [...prev];
      next[index] = value;
      return next;
    });
  }

  return {
    moves,
    setMoves,
    notes,
    setNotes,
    solutionError,
    setSolutionError,
    currentFen,
    firstTurn,
    currentTurn,
    lineEndedMessage,
    viewedPly,
    viewedFen,
    viewedLastMove,
    isViewingHistory,
    goToPly,
    formattedPgn,
    handleMoveSubmit,
    handleRemoveLast,
    handleNoteChange,
  };
}

export type PuzzleSolutionMoves = ReturnType<typeof usePuzzleSolutionMoves>;
