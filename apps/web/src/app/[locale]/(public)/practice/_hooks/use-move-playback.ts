import { useCallback, useEffect, useRef, useState } from 'react';

import { ChessGameManager } from '@blindfold-chess/features/chess-core';

import type { MoveSquares } from '@/lib/board/move-squares';

type UseMovePlaybackProps = {
  initialFen: string;
  moves: string[];
  intervalMs?: number;
  onPlaybackComplete?: () => void;
  autoPlayDelayMs?: number;
};

export function useMovePlayback({
  initialFen,
  moves,
  intervalMs = 800,
  onPlaybackComplete,
  autoPlayDelayMs,
}: UseMovePlaybackProps) {
  const [currentFen, setCurrentFen] = useState(initialFen);
  const [currentMoveIndex, setCurrentMoveIndex] = useState(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [lastMove, setLastMove] = useState<MoveSquares | null>(null);

  const chessRef = useRef<ChessGameManager | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  // Initialize or reset manager state
  const resetPlayback = useCallback(() => {
    chessRef.current = new ChessGameManager(initialFen);
    setCurrentFen(initialFen);
    setCurrentMoveIndex(-1);
    setIsPlaying(false);
    setHasPlayed(false);
    setLastMove(null);
  }, [initialFen]);

  // Handle underlying initialization on prop change
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    resetPlayback();
  }, [resetPlayback]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
      }
    };
  }, []);

  // Internal logical step handler
  const playNextMove = useCallback(
    (fromIndex?: number) => {
      if (!chessRef.current) return;

      const nextIndex = fromIndex !== undefined ? fromIndex : currentMoveIndex + 1;

      if (nextIndex >= moves.length) {
        setIsPlaying(false);
        setHasPlayed(true);
        if (intervalRef.current) {
          clearTimeout(intervalRef.current);
          intervalRef.current = null;
        }
        onPlaybackComplete?.();
        return;
      }

      const move = moves[nextIndex];
      try {
        const result = chessRef.current.move(move);
        if (result) {
          setCurrentFen(chessRef.current.fen());
          setCurrentMoveIndex(nextIndex);
          setLastMove({ from: result.from, to: result.to });
        }
      } catch (error) {
        console.error('Error playing move during playback:', error);
        setIsPlaying(false);
        if (intervalRef.current) {
          clearTimeout(intervalRef.current);
          intervalRef.current = null;
        }
      }
    },
    [currentMoveIndex, moves, onPlaybackComplete]
  );

  // Core recursive effect loop mimicking setInterval via chained setTimeouts for safety
  useEffect(() => {
    if (isPlaying && currentMoveIndex >= 0 && currentMoveIndex < moves.length) {
      intervalRef.current = setTimeout(() => {
        playNextMove();
      }, intervalMs);
    }

    return () => {
      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isPlaying, currentMoveIndex, moves.length, intervalMs, playNextMove]);

  // Public methods
  const play = useCallback(() => {
    if (isPlaying) return;

    // Start fresh if we haven't played or reached the end
    const shouldReset = !hasPlayed || currentMoveIndex >= moves.length - 1;
    if (shouldReset) {
      resetPlayback();
    }

    setIsPlaying(true);

    // Resolve the start index synchronously here rather than inside the
    // setTimeout callback. `resetPlayback()` schedules `setCurrentMoveIndex(-1)`
    // but does not apply it synchronously, so reading `currentMoveIndex` from
    // the closure inside the timeout sees the PRE-reset value — previously
    // that caused the first Replay click after a completed playback to
    // dispatch `playNextMove(moves.length)`, which bailed immediately and
    // looked like a no-op to the user.
    const startIndex = shouldReset ? 0 : currentMoveIndex + 1;

    const delay = autoPlayDelayMs !== undefined ? autoPlayDelayMs : 0;
    setTimeout(() => {
      playNextMove(startIndex);
    }, delay);
  }, [
    isPlaying,
    hasPlayed,
    currentMoveIndex,
    moves.length,
    resetPlayback,
    playNextMove,
    autoPlayDelayMs,
  ]);

  const pause = useCallback(() => {
    setIsPlaying(false);
    if (intervalRef.current) {
      clearTimeout(intervalRef.current);
      intervalRef.current = null;
    }
  }, []);

  const jumpToMove = useCallback(
    (targetIndex: number) => {
      if (isPlaying || targetIndex >= moves.length || targetIndex < -1) return;

      const manager = new ChessGameManager(initialFen);
      let lastMoveResult: MoveSquares | null = null;

      for (let i = 0; i <= targetIndex; i++) {
        try {
          const result = manager.move(moves[i]);
          lastMoveResult = { from: result.from, to: result.to };
        } catch (error) {
          console.error('Error replaying move to index:', error);
          return;
        }
      }

      chessRef.current = manager;
      setCurrentFen(manager.fen());
      setCurrentMoveIndex(targetIndex);
      setLastMove(lastMoveResult);
      setHasPlayed(true); // Treat jumps as having interacted with the playback
    },
    [isPlaying, initialFen, moves]
  );

  return {
    currentFen,
    currentMoveIndex,
    isPlaying,
    hasPlayed,
    lastMove,
    play,
    pause,
    jumpToMove,
    resetPlayback,
  };
}
