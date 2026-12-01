import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  ALGEBRAIC_NOTATION_QUESTIONS,
  getQuestionDescription,
} from "@blindfold-chess/features/algebraic-notation";

import { useDemoAnswerLoop } from "../../../lib/use-demo-answer-loop";
import { fontSize, spacing, useTheme } from "../../../theme";
import { useQuestionLocale } from "../hooks";
import { AnswerOptions } from "./AnswerOptions";
import { MoveBoard } from "./MoveBoard";

/** The session's first question (1. e4), so the demo is a real question. */
const DEMO_QUESTION = ALGEBRAIC_NOTATION_QUESTIONS[0]!;

/** Small enough to leave the choices and the articles on screen. */
const DEMO_BOARD_SIZE = 180;

/** As wide as the board, so the choices sit square under it. */
const OPTIONS_WIDTH = DEMO_BOARD_SIZE + 40;

/**
 * The setup screen's demo: the first question of a run, shrunk. The board
 * plays the move as the session's does (the position before it under the
 * play button, then the cut to the position after), pressing the button by
 * itself, and the four choices stand under it in two
 * columns. Like every module's demo it plays the answer on a loop: the
 * right choice takes the session's green border, then the board goes back
 * to the position before the move for the next round.
 *
 * `MoveBoard` cuts to the move once per mount, so each round remounts it
 * with a new key when the answer clears. The web's setup has no demo.
 */
export function HowToPlayDemo() {
  const { colors } = useTheme();
  const locale = useQuestionLocale();
  const answered = useDemoAnswerLoop();
  const [round, setRound] = useState(0);
  const [wasAnswered, setWasAnswered] = useState(answered);

  // A new round starts when the answer clears: adjust during render rather
  // than in an effect, so the board never paints the old round's position.
  if (wasAnswered !== answered) {
    setWasAnswered(answered);
    if (!answered) setRound((n) => n + 1);
  }

  return (
    <View style={styles.container}>
      <Text style={[styles.question, { color: colors.mutedForeground }]}>
        {getQuestionDescription(DEMO_QUESTION, locale)}
      </Text>
      <MoveBoard
        key={round}
        fenBefore={DEMO_QUESTION.fenBefore}
        fenAfter={DEMO_QUESTION.fenAfter}
        move={DEMO_QUESTION.move}
        maxSize={DEMO_BOARD_SIZE}
        autoPlay
      />
      <View style={styles.options}>
        <AnswerOptions
          question={DEMO_QUESTION}
          selectedAnswer={answered ? DEMO_QUESTION.correctAnswer : ""}
          answered={answered}
          compact
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
    gap: spacing.md,
  },
  question: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
  options: {
    width: OPTIONS_WIDTH,
  },
});
