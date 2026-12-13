"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { useLatestRef } from "../common/use-latest-ref";

export type UseBatchTrainingSessionConfig<TQuestion, TAnswerData> = {
  /** Questions per generated batch. Default 100. */
  batchSize?: number;
  /**
   * Called on mount, then again (appending, never replacing) whenever 10 or
   * fewer questions remain.
   */
  generateBatch: (size: number) => TQuestion[];
  checkAnswer: (question: TQuestion, answerParams: TAnswerData) => boolean;
  /** How long the result shows before auto-advancing, in ms. Default 500. */
  feedbackDelayMs?: number | ((isCorrect: boolean) => number);
  /**
   * Default true. When false, a skip leaves the result on screen until
   * `handleNextAfterSkip` is called.
   */
  skipAutoAdvance?: boolean;
  /**
   * Default true. When false, a wrong answer leaves the result on screen until
   * `handleNextAfterIncorrect` is called. Correct answers always auto-advance.
   */
  incorrectAutoAdvance?: boolean;
};

export type UseBatchTrainingSessionReturn<TQuestion, TAnswerData> = {
  currentQuestion: TQuestion | null;
  hasQuestions: boolean;
  showResult: boolean;
  lastAnswer:
    | {
        correct: boolean;
        question: TQuestion;
        userAnswerData: TAnswerData;
        skipped: false;
      }
    | {
        correct: false;
        question: TQuestion;
        userAnswerData: null;
        skipped: true;
      }
    | null;
  correctCount: number;
  incorrectCount: number;
  /**
   * Score the current question. No-op when `isBlocked` is true or a result is
   * already showing. `onFeedbackStart` fires synchronously with the outcome.
   */
  handleAnswer: (
    answerData: TAnswerData,
    isBlocked?: boolean,
    onFeedbackStart?: (isCorrect: boolean) => void,
  ) => void;
  /** Record the current question as wrong (`skipped: true`); no-op while a result shows. */
  handleSkip: (onFeedbackStart?: (isCorrect: boolean) => void) => void;
  /** Manual advance; a no-op unless `skipAutoAdvance` is false. */
  handleNextAfterSkip: () => void;
  /** Manual advance; a no-op unless `incorrectAutoAdvance` is false. */
  handleNextAfterIncorrect: () => void;
};

/**
 * Questions per generated batch of an untimed training drill: the hook's
 * default `batchSize`, and the count the callers' generators are asked for.
 * Another batch is appended when the player reaches the end of one.
 */
export const TRAINING_BATCH_SIZE = 100;

/**
 * Untimed, endless drill over a pre-generated question list. Unlike
 * `useTimedSession` there is no countdown, clock or end condition: the
 * caller decides when to stop. `currentQuestion` is `null` until the first
 * batch has been generated in the mount effect.
 */
export function useBatchTrainingSession<TQuestion, TAnswerData>({
  batchSize = TRAINING_BATCH_SIZE,
  generateBatch,
  checkAnswer,
  feedbackDelayMs = 500,
  skipAutoAdvance = true,
  incorrectAutoAdvance = true,
}: UseBatchTrainingSessionConfig<
  TQuestion,
  TAnswerData
>): UseBatchTrainingSessionReturn<TQuestion, TAnswerData> {
  const [currentIndex, setCurrentIndex] = useState(0);
  const [questions, setQuestions] = useState<TQuestion[]>([]);
  const [answers, setAnswers] = useState<boolean[]>([]);
  const [showResult, setShowResult] = useState(false);
  const [lastAnswer, setLastAnswer] = useState<
    | {
        correct: boolean;
        question: TQuestion;
        userAnswerData: TAnswerData;
        skipped: false;
      }
    | {
        correct: false;
        question: TQuestion;
        userAnswerData: null;
        skipped: true;
      }
    | null
  >(null);

  const hasStarted = useRef(false);
  const generateBatchRef = useLatestRef(generateBatch);
  const batchSizeRef = useLatestRef(batchSize);

  useEffect(() => {
    if (hasStarted.current) return;
    hasStarted.current = true;

    const initialBatch = generateBatchRef.current(batchSizeRef.current);
    setQuestions(initialBatch);
  }, []);

  // Regenerate questions when running low
  useEffect(() => {
    if (questions.length > 0 && currentIndex >= questions.length - 10) {
      const newBatch = generateBatch(batchSize);
      setQuestions((prev) => [...prev, ...newBatch]);
    }
  }, [currentIndex, questions.length, batchSize, generateBatch]);

  const handleAnswer = useCallback(
    (
      answerData: TAnswerData,
      isBlocked: boolean = false,
      onFeedbackStart?: (isCorrect: boolean) => void,
    ) => {
      if (isBlocked || showResult) return;

      const currentQuestion = questions[currentIndex];
      const isCorrect = checkAnswer(currentQuestion, answerData);

      setAnswers((prev) => [...prev, isCorrect]);
      setLastAnswer({
        correct: isCorrect,
        question: currentQuestion,
        userAnswerData: answerData,
        skipped: false,
      });
      setShowResult(true);

      onFeedbackStart?.(isCorrect);

      if (isCorrect || incorrectAutoAdvance) {
        const delay =
          typeof feedbackDelayMs === "function"
            ? feedbackDelayMs(isCorrect)
            : feedbackDelayMs;

        setTimeout(() => {
          setShowResult(false);
          setLastAnswer(null);
          setCurrentIndex((prev) => prev + 1);
        }, delay);
      }
    },
    [
      currentIndex,
      questions,
      showResult,
      checkAnswer,
      feedbackDelayMs,
      incorrectAutoAdvance,
    ],
  );

  const handleSkip = useCallback(
    (onFeedbackStart?: (isCorrect: boolean) => void) => {
      if (showResult) return;

      const currentQuestion = questions[currentIndex];

      setAnswers((prev) => [...prev, false]);
      setLastAnswer({
        correct: false,
        question: currentQuestion,
        userAnswerData: null,
        skipped: true,
      });
      setShowResult(true);

      onFeedbackStart?.(false);

      if (skipAutoAdvance) {
        const delay =
          typeof feedbackDelayMs === "function"
            ? feedbackDelayMs(false)
            : feedbackDelayMs;

        setTimeout(() => {
          setShowResult(false);
          setLastAnswer(null);
          setCurrentIndex((prev) => prev + 1);
        }, delay);
      }
    },
    [currentIndex, questions, showResult, feedbackDelayMs, skipAutoAdvance],
  );

  const advanceToNext = useCallback(() => {
    setShowResult(false);
    setLastAnswer(null);
    setCurrentIndex((prev) => prev + 1);
  }, []);

  const handleNextAfterSkip = useCallback(() => {
    if (skipAutoAdvance) return;
    advanceToNext();
  }, [skipAutoAdvance, advanceToNext]);

  const handleNextAfterIncorrect = useCallback(() => {
    if (incorrectAutoAdvance) return;
    advanceToNext();
  }, [incorrectAutoAdvance, advanceToNext]);

  return {
    currentQuestion: questions[currentIndex] ?? null,
    hasQuestions: questions.length > 0,
    showResult,
    lastAnswer,
    correctCount: answers.filter((a) => a).length,
    incorrectCount: answers.filter((a) => !a).length,
    handleAnswer,
    handleSkip,
    handleNextAfterSkip,
    handleNextAfterIncorrect,
  };
}
