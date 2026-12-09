'use client';

import { useCallback, useRef, useState } from 'react';

import { isValidSquare } from '@blindfold-chess/features/common';
import type { RoutePlannerProblemResult } from '@blindfold-chess/features/route-planner';
import type { Square } from '@blindfold-chess/types';

import { useAlgebraicKeyboardInput } from '@/app/[locale]/(public)/practice/_hooks/use-algebraic-keyboard-input';

import { useStagedCoordinate } from '../../../_hooks/use-staged-coordinate';
import type { PieceType } from '../../../_lib/pieces';
import { findShortestPath, validateUserPath } from '../../../_lib/route-planner-api';
import { MovesHistory } from './MovesHistory';
import { SubmitArea } from './SubmitArea';

type Props = {
  currentProblem: { piece: PieceType; start: Square; end: Square };
  isDisabled: boolean;
  showFeedback: boolean;
  isPaused: boolean;
  countdown: number | null;
  /**
   * `userPath` is the path as submitted (goal square appended). A server-run
   * challenge grades that path, not `success`, so it must always be passed:
   * without it the session would send an empty path and the answer would be
   * marked wrong on the server.
   */
  onAnswer: (success: boolean, userPath: readonly Square[]) => void;
  onRecordResult: (result: RoutePlannerProblemResult) => void;
};

/**
 * Per-problem view. Mounted with a problem-identity `key` by the parent, so
 * React automatically discards local state (moves, staged coord, feedback
 * marker) when a new problem arrives — replacing the previous
 * `prevProblemRef` useEffect reset pattern.
 */
export function ProblemBody({
  currentProblem,
  isDisabled,
  showFeedback,
  isPaused,
  countdown,
  onAnswer,
  onRecordResult,
}: Props) {
  const [moves, setMoves] = useState<Square[]>([]);
  const [lastAnswerCorrect, setLastAnswerCorrect] = useState<boolean | null>(null);

  const staged = useStagedCoordinate({ disabled: isDisabled });

  const addMove = useCallback((square: string) => {
    // Keypad input arrives as a raw string; this is the parse boundary.
    if (!isValidSquare(square)) return;
    setMoves((prev) => [...prev, square]);
  }, []);

  const handleUndo = useCallback(() => {
    setMoves((prev) => (prev.length === 0 ? prev : prev.slice(0, -1)));
    staged.resetStage();
  }, [staged]);

  const handleFilePress = useCallback(
    (file: string) => {
      const next = staged.pressFile(file);
      if (next.selectedFile !== null && next.selectedRank !== null) {
        addMove(`${next.selectedFile}${next.selectedRank}`);
        staged.resetStage();
      }
    },
    [staged, addMove]
  );

  const handleRankPress = useCallback(
    (rank: string) => {
      const next = staged.pressRank(rank);
      if (next.selectedFile !== null && next.selectedRank !== null) {
        addMove(`${next.selectedFile}${next.selectedRank}`);
        staged.resetStage();
      }
    },
    [staged, addMove]
  );

  // One character per press, as typed: `c3` → `c` → (gone). The undo
  // button still drops the whole square.
  const handleBackspace = useCallback(() => {
    if (staged.clearStage()) return;
    const last = moves.at(-1);
    if (last === undefined) return;
    setMoves(moves.slice(0, -1));
    staged.reopenSquare(last);
  }, [staged, moves]);

  const handleSubmitAnswer = useCallback(() => {
    if (isDisabled || showFeedback || isPaused || countdown !== null) return;

    const finalMoves = [...moves];
    if (finalMoves.length > 0 && finalMoves[finalMoves.length - 1] !== currentProblem.end) {
      finalMoves.push(currentProblem.end);
    } else if (finalMoves.length === 0) {
      finalMoves.push(currentProblem.end);
    }

    const validation = validateUserPath(
      currentProblem.piece,
      currentProblem.start,
      finalMoves,
      currentProblem.end
    );
    const shortestPath =
      findShortestPath(currentProblem.piece, currentProblem.start, currentProblem.end) || [];

    const success = validation.valid;

    setMoves(finalMoves);
    setLastAnswerCorrect(success);

    onRecordResult({
      piece: currentProblem.piece,
      start: currentProblem.start,
      end: currentProblem.end,
      success,
      userPath: finalMoves,
      shortestPath,
    });

    onAnswer(success, finalMoves);
  }, [
    currentProblem,
    moves,
    isDisabled,
    showFeedback,
    isPaused,
    countdown,
    onAnswer,
    onRecordResult,
  ]);

  const containerRef = useRef<HTMLDivElement>(null);

  // Mirrors the submit button's `disabled` (`isDisabled` already detaches
  // the listener): Enter must not submit an empty path the button refuses.
  const handleEnter = useCallback(() => {
    if (moves.length > 0) handleSubmitAnswer();
  }, [moves.length, handleSubmitAnswer]);

  useAlgebraicKeyboardInput({
    onFile: handleFilePress,
    onRank: handleRankPress,
    onBackspace: handleBackspace,
    onEnter: handleEnter,
    containerRef,
    enabled: !isDisabled,
  });

  // While the hook is not in feedback mode, suppress the stale marker.
  const effectiveLastAnswer = showFeedback ? lastAnswerCorrect : null;

  return (
    <div ref={containerRef} className="space-y-4">
      <MovesHistory
        start={countdown === null ? currentProblem.start : null}
        end={countdown === null ? currentProblem.end : null}
        moves={moves}
        showFeedback={showFeedback}
        lastAnswerCorrect={effectiveLastAnswer}
        onUndo={handleUndo}
      />
      <SubmitArea
        piece={currentProblem.piece}
        selectedFile={staged.selectedFile}
        selectedRank={staged.selectedRank}
        onFilePress={handleFilePress}
        onRankPress={handleRankPress}
        onSubmit={handleSubmitAnswer}
        isDisabled={isDisabled}
        movesCount={moves.length}
      />
    </div>
  );
}
