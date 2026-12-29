import { useEffect, useMemo, useState } from 'react';

import {
  getStartingFen,
  replayMoves,
  validateMoveSequence,
} from '@blindfold-chess/features/chess-core';
import type { AlgebraicNotation } from '@blindfold-chess/types';

import { parseFenMeta } from '@/app/[locale]/(public)/games/play/_lib/fen-utils';

type UseRecallInitProps = {
  /** The game's moves in SAN. */
  moves: AlgebraicNotation[];
  initialOffset: number;
  startingFen?: string;
};

type UseRecallInitReturn = {
  originalMoves: AlgebraicNotation[];
  currentMoveIndex: number;
  setCurrentMoveIndex: React.Dispatch<React.SetStateAction<number>>;
  userMoves: AlgebraicNotation[];
  setUserMoves: React.Dispatch<React.SetStateAction<AlgebraicNotation[]>>;
  isCompleted: boolean;
  setIsCompleted: React.Dispatch<React.SetStateAction<boolean>>;
  startsAsBlack: boolean;
  startMoveNumber: number;
  gamePositions: ReturnType<typeof replayMoves>;
};

/**
 * Hook responsible for move validation and initial game state setup.
 */
export function useRecallInit({
  moves,
  initialOffset,
  startingFen,
}: UseRecallInitProps): UseRecallInitReturn {
  const [originalMoves, setOriginalMoves] = useState<AlgebraicNotation[]>([]);
  const [currentMoveIndex, setCurrentMoveIndex] = useState(initialOffset);
  const [userMoves, setUserMoves] = useState<AlgebraicNotation[]>([]);
  const [isCompleted, setIsCompleted] = useState(false);

  // Pre-compute starting position info from FEN
  const { startsAsBlack, startMoveNumber } = useMemo(
    () => parseFenMeta(startingFen),
    [startingFen]
  );

  // Load the moves on mount
  useEffect(() => {
    try {
      const fen = startingFen ?? getStartingFen();
      const result = validateMoveSequence(fen, moves);
      const validMoves = result.validMoves;

      // oxlint-disable-next-line react/set-state-in-effect -- written before this rule was enabled; not yet rewritten
      setOriginalMoves(validMoves);

      if (initialOffset > 0 && initialOffset <= validMoves.length) {
        const restoredMoves = validMoves.slice(0, initialOffset);
        setUserMoves(restoredMoves);

        if (initialOffset >= validMoves.length) {
          setIsCompleted(true);
        }
      }
    } catch (error) {
      console.error('Error loading the recall moves:', error);
    }
  }, [moves, initialOffset, startingFen]);

  // Pre-compute all game positions
  const gamePositions = useMemo(() => {
    return replayMoves(originalMoves as string[], startingFen);
  }, [originalMoves, startingFen]);

  // Update URL with current offset
  useEffect(() => {
    if (originalMoves.length > 0 && currentMoveIndex > 0) {
      const params = new URLSearchParams(window.location.search);
      params.set('offset', currentMoveIndex.toString());
      const newUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState({}, '', newUrl);
    }
  }, [currentMoveIndex, originalMoves.length]);

  return {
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
  };
}
