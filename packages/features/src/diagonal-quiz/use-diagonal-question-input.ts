"use client";

import type { Square } from "@blindfold-chess/types";
import { useCallback, useEffect, useRef } from "react";

import { getCornerInfo } from "./logic";
import { type ActiveField, useDiagonalInput } from "./use-diagonal-input";

type UseDiagonalQuestionInputProps = {
  /** The square asked about; null before the first one arrives. */
  currentSquare: Square | null;
  /** Whether the verdict on the last answer is showing. */
  showResult: boolean;
  /** Drops every keystroke and field selection (countdown, pause, verdict). */
  disabled: boolean;
  /** Both answers, in the form `useDiagonalInput` reports them. */
  onAnswer: (diagonal: string, antiDiagonal: string) => void;
};

/**
 * `useDiagonalInput` for a run of questions: a corner square takes a single
 * square as its answer for the diagonal that has only one, and the fields are
 * cleared for every new question.
 */
export function useDiagonalQuestionInput({
  currentSquare,
  showResult,
  disabled,
  onAnswer,
}: UseDiagonalQuestionInputProps) {
  const { singleDiagonal, singleAntiDiagonal } = currentSquare
    ? getCornerInfo(currentSquare)
    : { singleDiagonal: false, singleAntiDiagonal: false };

  const input = useDiagonalInput({
    onBothComplete: onAnswer,
    disabled,
    allowSingleSquareDiagonal: singleDiagonal,
    allowSingleSquareAntiDiagonal: singleAntiDiagonal,
  });
  const { reset, setActiveField } = input;

  // Two signs of a new question, because neither covers every case: the
  // square can change without a verdict (a skip), and the square after a
  // verdict can be the same one again. Compared with the previous value so a
  // render without a new question never wipes what is being typed.
  const prevSquareRef = useRef(currentSquare);
  useEffect(() => {
    if (prevSquareRef.current !== currentSquare) {
      prevSquareRef.current = currentSquare;
      reset();
    }
  }, [currentSquare, reset]);
  const prevShowResultRef = useRef(showResult);
  useEffect(() => {
    if (prevShowResultRef.current && !showResult) reset();
    prevShowResultRef.current = showResult;
  }, [showResult, reset]);

  const handleFieldClick = useCallback(
    (field: ActiveField) => {
      if (!disabled) setActiveField(field);
    },
    [disabled, setActiveField],
  );

  return { ...input, singleDiagonal, singleAntiDiagonal, handleFieldClick };
}

export type UseDiagonalQuestionInputReturn = ReturnType<
  typeof useDiagonalQuestionInput
>;
