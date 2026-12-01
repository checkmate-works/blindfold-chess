import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";

import {
  ALGEBRAIC_NOTATION_QUESTIONS,
  getQuestionDescription,
} from "@blindfold-chess/features/algebraic-notation";
import { replayMoves } from "@blindfold-chess/features/chess-core";

import { useDemoAnswerLoop } from "../../../lib/use-demo-answer-loop";
import { spacing, fontSize, useTheme } from "../../../theme";
import { ChessBoard } from "../../ai-game/components";
import { useQuestionLocale } from "../hooks";
import { AnswerOptions } from "./AnswerOptions";

/** The session's first question (1. e4), so the demo is a real question. */
const DEMO_QUESTION = ALGEBRAIC_NOTATION_QUESTIONS[0]!;

/** Small enough to leave the choices and the articles on screen. */
const DEMO_BOARD_SIZE = 180;

/** As wide as the board, so the choices sit square under it. */
const OPTIONS_WIDTH = DEMO_BOARD_SIZE + 40;

/**
 * The setup screen's demo: the first question of a run, shrunk. The board
 * is a still picture of the position after the move, its two squares
 * marked when the player's last-move highlight is on; the four choices
 * stand under it in two columns. Like every module's demo the choices play
 * the answer on a loop: the right one takes the session's green border.
 *
 * The board does not play the move as the session's does: a board cutting
 * between two positions on a loop, beside the choices' loop, made the
 * whole section flicker. The web's setup has no demo.
 */
export function HowToPlayDemo() {
  const { colors } = useTheme();
  const locale = useQuestionLocale();
  const answered = useDemoAnswerLoop();
  const lastMove = useMemo(
    () =>
      replayMoves([DEMO_QUESTION.move], DEMO_QUESTION.fenBefore)[1]?.lastMove ??
      null,
    [],
  );

  return (
    <View style={styles.container}>
      <Text style={[styles.question, { color: colors.mutedForeground }]}>
        {getQuestionDescription(DEMO_QUESTION, locale)}
      </Text>
      <ChessBoard
        fen={DEMO_QUESTION.fenAfter}
        lastMove={lastMove}
        showCoordinates
        maxSize={DEMO_BOARD_SIZE}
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
