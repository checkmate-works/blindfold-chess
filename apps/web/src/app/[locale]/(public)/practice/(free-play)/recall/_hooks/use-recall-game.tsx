import { useCallback, useMemo, useState } from 'react';

import type { replayMoves } from '@blindfold-chess/features/chess-core';
import type { FormattedPgnMove } from '@blindfold-chess/features/chess-core';
import { formatMovesToPgn } from '@blindfold-chess/features/chess-core';
import { appliedPliesAt } from '@blindfold-chess/features/game-play';
import type { RecallMoveFeedback } from '@blindfold-chess/features/recall';
import type { AlgebraicNotation, Side } from '@blindfold-chess/types';

import type { MoveSquares } from '@/lib/board/move-squares';

import { useMoveNavigation } from '@/app/[locale]/(public)/games/play/_hooks/use-move-navigation';
import { getMovingSide } from '@/app/[locale]/(public)/games/play/_lib/fen-utils';

import type { MoveLogEntry } from '../_lib';
import { isPlayerTurn as computeIsPlayerTurn } from '../_lib';
import { useRecallActions } from './use-recall-actions';
import { useRecallInit } from './use-recall-init';
import { useRecallSettings } from './use-recall-settings';

type Props = {
  pgn: string;
  /** Pre-parsed SAN move list, taking precedence over `pgn` when present. See `useRecallInit`. */
  moves?: AlgebraicNotation[];
  playerColor: Side;
  autoOpponent: boolean;
  initialOffset?: number;
  startingFen?: string;
};

type RecallGameReturn = {
  gameProgress: {
    originalMoves: AlgebraicNotation[];
    currentMoveIndex: number;
    userMoves: AlgebraicNotation[];
    isCompleted: boolean;
    totalMoves: number;
    progress: number;
  };
  boardState: {
    currentFen: string;
    displayFen: string | null;
    currentLastMove: MoveSquares | null;
    gamePositions: ReturnType<typeof replayMoves>;
  };
  moveInput: {
    value: string;
    setValue: (v: string) => void;
    isAnalyzingAll: boolean;
    lastFeedback: RecallMoveFeedback | null;
    clearFeedback: () => void;
  };
  moveLog: {
    entries: MoveLogEntry[];
  };
  settings: {
    autoOpponent: boolean;
    setAutoOpponent: (v: boolean) => void;
    dontKnowCount: number;
    isPlayerTurn: boolean;
  };
  navigation: {
    currentPosition: number;
    navigateToPosition: (pos: number) => void;
    navigateToStart: () => void;
    navigateToEnd: () => void;
    navigatePrevious: () => void;
    navigateNext: () => void;
  };
  actions: {
    handleSubmitMove: (move: AlgebraicNotation) => void;
    handleDontKnow: () => void;
    handleAnalyzeAll: () => void;
  };
  formattedPgn: FormattedPgnMove[];
};

export function useRecallGame({
  pgn,
  moves,
  playerColor,
  autoOpponent: initialAutoOpponent,
  initialOffset = 0,
  startingFen,
}: Props): RecallGameReturn {
  // Initialization: PGN parsing, move validation, game positions
  const {
    originalMoves,
    currentMoveIndex,
    setCurrentMoveIndex,
    userMoves,
    setUserMoves,
    isCompleted,
    setIsCompleted,
    startsAsBlack,
    startMoveNumber,
    gamePositions,
  } = useRecallInit({ pgn, moves, initialOffset, startingFen });

  // Local state
  const [moveInputValue, setMoveInputValue] = useState('');
  const { autoOpponent, setAutoOpponent } = useRecallSettings({
    initialAutoOpponent,
  });
  const [moveLog, setMoveLog] = useState<MoveLogEntry[]>([]);

  // Navigation runs over the moves recalled so far, never the whole game: a
  // cursor that could reach further would show the moves still to be recalled.
  const navigation = useMoveNavigation({ moves: userMoves, startingFen });
  const { currentPosition, displayFen, latestFen } = navigation;

  // Check if current move is player's turn
  const playerTurn = useMemo(
    () =>
      computeIsPlayerTurn(currentMoveIndex, playerColor, autoOpponent, startingFen, getMovingSide),
    [currentMoveIndex, playerColor, autoOpponent, startingFen]
  );

  // Hooks: Actions
  const {
    isAnalyzingAll,
    dontKnowCount,
    lastFeedback,
    clearFeedback,
    handleSubmitMove: rawHandleSubmit,
    handleDontKnow: rawHandleDontKnow,
    handleAnalyzeAll,
  } = useRecallActions({
    originalMoves,
    userMoves,
    currentMoveIndex,
    startsAsBlack,
    startMoveNumber,
    isPlayerTurn: playerTurn,
    autoOpponent,
    isCompleted,
    setUserMoves,
    setCurrentMoveIndex,
    setMoveLog,
    setIsCompleted,
  });

  const handleSubmitMove = useCallback(
    (move: AlgebraicNotation) => rawHandleSubmit(move, setMoveInputValue),
    [rawHandleSubmit]
  );

  const handleDontKnow = useCallback(
    () => rawHandleDontKnow(setMoveInputValue),
    [rawHandleDontKnow]
  );

  const totalMoves = originalMoves.length;
  const progress = currentMoveIndex;

  // Format moves for display
  const formattedPgn = useMemo(
    () => formatMovesToPgn(userMoves, startsAsBlack, startMoveNumber),
    [userMoves, startsAsBlack, startMoveNumber]
  );

  // Calculate last move for highlighting based on current position
  const currentLastMove = useMemo(() => {
    // The start (-2) maps to index 0, which has no last move.
    const posIndex = appliedPliesAt(currentPosition, userMoves.length);

    if (posIndex <= 0 || posIndex >= gamePositions.length) return null;

    return gamePositions[posIndex].lastMove ?? null;
  }, [currentPosition, userMoves.length, gamePositions]);

  return {
    gameProgress: {
      originalMoves,
      currentMoveIndex,
      userMoves,
      isCompleted,
      totalMoves,
      progress,
    },
    boardState: {
      currentFen: latestFen,
      displayFen,
      currentLastMove,
      gamePositions,
    },
    moveInput: {
      value: moveInputValue,
      setValue: setMoveInputValue,
      isAnalyzingAll,
      lastFeedback,
      clearFeedback,
    },
    moveLog: {
      entries: moveLog,
    },
    settings: {
      autoOpponent,
      setAutoOpponent,
      dontKnowCount,
      isPlayerTurn: playerTurn,
    },
    navigation,
    actions: {
      handleSubmitMove,
      handleDontKnow,
      handleAnalyzeAll,
    },
    formattedPgn,
  };
}
