import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import { replayMoves } from "@blindfold-chess/features/chess-core";

import { ProblemDetailsList, problemVerdict } from "../../../components";
import { fontSize, monoFont, spacing, useTheme } from "../../../theme";
import { ChessBoard } from "../../ai-game/components";
import type { AnsweredQuestion } from "../lib/result-params";
import { AnswerOptions } from "./AnswerOptions";
import { QuestionExplanation } from "./QuestionExplanation";

/** Small enough that an open row shows the board and its choices together. */
const BOARD_SIZE = 200;

/**
 * "Problem Details" under the result, as the challenge modules' results
 * have it: each question's row names the move in notation and opens onto
 * the position after it (its squares marked when the player's last-move
 * highlight is on), the four choices as the session left them (the pick
 * and the right one coloured) and the explanation. The web's free-play
 * result has no list; it is here so the result reads like every other
 * practice's, and the rows answered wrong start open.
 */
export function AlgebraicNotationProblemList({
  answers,
}: {
  answers: readonly AnsweredQuestion[];
}) {
  return (
    <ProblemDetailsList
      problems={answers}
      verdictOf={(answer) => problemVerdict({ correct: answer.correct })}
      renderSubtitle={(answer) => (
        <MoveLabel move={answer.question.correctAnswer} />
      )}
      renderDetails={(answer) => <AnswerDetails answer={answer} />}
      rowTestIDPrefix="algebraic-notation-problem"
    />
  );
}

function MoveLabel({ move }: { move: string }) {
  const { colors } = useTheme();
  return (
    <Text style={[styles.move, { color: colors.mutedForeground }]}>{move}</Text>
  );
}

function AnswerDetails({ answer }: { answer: AnsweredQuestion }) {
  const { question, selected } = answer;
  const lastMove = useMemo(
    () => replayMoves([question.move], question.fenBefore)[1]?.lastMove ?? null,
    [question],
  );

  return (
    <View style={styles.details}>
      <View style={styles.board}>
        <ChessBoard
          fen={question.fenAfter}
          lastMove={lastMove}
          showCoordinates
          maxSize={BOARD_SIZE}
        />
      </View>
      <AnswerOptions
        question={question}
        selectedAnswer={selected}
        answered
        compact
      />
      <QuestionExplanation question={question} />
    </View>
  );
}

const styles = StyleSheet.create({
  // The web's `text-sm text-muted-foreground`, in the notation's mono face.
  move: {
    fontSize: fontSize.sm,
    lineHeight: 20,
    fontFamily: monoFont,
  },
  details: {
    gap: spacing.md,
  },
  board: {
    alignItems: "center",
  },
});
