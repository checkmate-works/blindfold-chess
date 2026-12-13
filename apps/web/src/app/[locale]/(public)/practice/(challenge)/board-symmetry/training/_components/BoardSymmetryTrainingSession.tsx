'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  checkSymmetryAnswer,
  generateProblem,
  pickSymmetryCoordinate,
} from '@blindfold-chess/features/board-symmetry';
import type {
  BoardSymmetryProblem,
  SymmetryAnswer,
  SymmetryPick,
} from '@blindfold-chess/features/board-symmetry';
import { FEEDBACK_FLASH_MS, applyCoordinateBackspace } from '@blindfold-chess/features/common';
import {
  TRAINING_BATCH_SIZE,
  useBatchTrainingSession,
} from '@blindfold-chess/features/practice-session';

import { useTrainingSessionShell } from '@/app/[locale]/(public)/practice/(challenge)/_hooks/use-training-session-shell';
import { PAGE_PANEL_SCROLL_MARGIN } from '@/app/[locale]/_components/PagePanel';
import type { Locale } from '@/app/[locale]/_lib/types';

import { BoardSymmetryPlaySkeleton } from '../../_components/BoardSymmetryPlaySkeleton';
import { BoardSymmetryTrainingPlaying } from './BoardSymmetryTrainingPlaying';

type Props = {
  locale: Locale;
};

/**
 * Untimed board-symmetry drill. The session flow — the problem list, the
 * right/wrong counters and the verdict flash before the next problem — is
 * `useBatchTrainingSession`, the hook every other training screen on both
 * apps runs on; this screen keeps only the file/rank selection.
 *
 * The answer is submitted from the pickers' tap handler through
 * `pickSymmetryCoordinate`, not from an effect watching the selection. The
 * session hides the result and moves to the next problem in the same render,
 * so an effect that submits "when file and rank are both set" would still see
 * the previous problem's file and rank there and submit them to the new
 * problem before the pickers are cleared; reordering the effects does not
 * help, because both see the same stale selection.
 */
export default function BoardSymmetryTrainingSession({ locale }: Props) {
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [selectedRank, setSelectedRank] = useState<string | null>(null);

  const {
    currentQuestion: problem,
    hasQuestions,
    showResult,
    lastAnswer,
    correctCount,
    incorrectCount,
    handleAnswer,
  } = useBatchTrainingSession<BoardSymmetryProblem, SymmetryAnswer>({
    batchSize: TRAINING_BATCH_SIZE,
    generateBatch: (size) => Array.from({ length: size }, () => generateProblem()),
    checkAnswer: (question, { file, rank }) => checkSymmetryAnswer(file, rank, question).isCorrect,
    feedbackDelayMs: (correct) =>
      correct ? FEEDBACK_FLASH_MS.correct : FEEDBACK_FLASH_MS.incorrect,
  });

  const { sessionElementId, handleEndTraining } = useTrainingSessionShell({
    locale,
    slug: 'board-symmetry',
  });

  // Clear the pickers when the next problem arrives.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- written before this rule was enabled; not yet rewritten
    setSelectedFile(null);
    setSelectedRank(null);
  }, [problem]);

  // The next selection is computed from this render's state, outside any
  // setState updater, so handleAnswer runs once per tap that completes the
  // selection and never on a render the user did not cause. While the verdict
  // shows, the pickers do not change at all, as the pad is locked then.
  const handlePick = (pick: SymmetryPick) => {
    if (showResult) return;
    const { selection, answer } = pickSymmetryCoordinate(
      { file: selectedFile, rank: selectedRank },
      pick,
      showResult
    );
    setSelectedFile(selection.file);
    setSelectedRank(selection.rank);
    if (answer) handleAnswer(answer);
  };

  // Rank-first deletion: clear the rank if present, otherwise clear the file.
  const handleBackspace = useCallback(() => {
    if (showResult) return;
    const { next } = applyCoordinateBackspace({ selectedFile, selectedRank });
    setSelectedFile(next.selectedFile);
    setSelectedRank(next.selectedRank);
  }, [showResult, selectedFile, selectedRank]);

  // The hook has a first render with no problem; show the skeleton there.
  if (!hasQuestions || !problem) {
    return (
      <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
        <BoardSymmetryPlaySkeleton />
      </div>
    );
  }

  return (
    <div id={sessionElementId} className={`min-h-screen ${PAGE_PANEL_SCROLL_MARGIN}`}>
      <BoardSymmetryTrainingPlaying
        problem={problem}
        selectedFile={selectedFile}
        selectedRank={selectedRank}
        isCorrect={showResult && lastAnswer ? lastAnswer.correct : null}
        correctCount={correctCount}
        incorrectCount={incorrectCount}
        onFileToggle={(value) => handlePick({ kind: 'file', value })}
        onRankToggle={(value) => handlePick({ kind: 'rank', value })}
        onBackspace={handleBackspace}
        isProcessing={showResult}
        onEndTraining={handleEndTraining}
        locale={locale}
      />
    </div>
  );
}
