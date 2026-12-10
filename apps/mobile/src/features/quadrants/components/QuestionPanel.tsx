import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  QuadrantId,
  QuadrantQuestion,
} from "@blindfold-chess/features/quadrants";

import {
  BoardCountdown,
  STATIC_BOARD_RADIUS,
  TurnIndicator,
} from "../../../components";
import { useBoardSizeLimit, useContentWidth } from "../../../layout";
import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";
import { QuadrantBoard } from "./QuadrantBoard";

/**
 * The play board's widest, the coordinate quiz's: a phone is narrower, so
 * the board spans the screen edge to edge with square corners, and the
 * quarters are as large a target as the screen allows. On a wider screen it
 * stops here and rounds its corners. The web's quadrants board stops at
 * `max-w-xs` (320) instead, which on a phone leaves a margin either side.
 * In a session's board pane the pane's limit replaces it
 * (`useBoardSizeLimit`).
 */
const PLAY_BOARD_MAX_SIZE = 448;

type QuestionLeadProps = {
  /** The question asked; null before the first one, which draws nothing. */
  question: QuadrantQuestion | null;
  /**
   * The challenge's countdown. While set, the side and the square are
   * hidden (their rows keep their height); training leaves it out.
   */
  countdown?: number | null;
};

/**
 * What the web's quadrants play area shows above its board, with its
 * `space-y-4`: which side the board is seen from, then the question
 * (`text-2xl font-bold`). The session's frame draws it over the board on a
 * phone and beside it where the board has a pane of its own, so it is a
 * part of its own and carries the 16 that separates it from what follows.
 */
export function QuestionLead({
  question,
  countdown = null,
}: QuestionLeadProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  if (!question) return null;
  const countingDown = countdown !== null;
  const white = question.orientation === "white";

  return (
    <View style={styles.lead}>
      <TurnIndicator
        side={question.orientation}
        label={
          white
            ? t("quadrants.session.whiteToMove")
            : t("quadrants.session.blackToMove")
        }
        hidden={countingDown}
        variant="web"
      />

      <Text
        style={[
          styles.question,
          { color: colors.foreground },
          countingDown && styles.hidden,
        ]}
      >
        {t("quadrants.session.question", { square: question.square })}
      </Text>
    </View>
  );
}

type QuestionBoardProps = {
  /** The question asked; null before the first one, which draws nothing. */
  question: QuadrantQuestion | null;
  /** The quadrant that held the square, while feedback shows. */
  correctQuadrant: QuadrantId | null;
  /** The quadrant the player wrongly picked, while feedback shows. */
  wrongQuadrant: QuadrantId | null;
  onAnswer: (quadrant: QuadrantId) => void;
  disabled: boolean;
  /**
   * The challenge's countdown. While set, the count stands over the board
   * and the quarters take no tap; training leaves it out.
   */
  countdown?: number | null;
};

/**
 * The board the player answers on, turned to the question's side, with the
 * challenge's countdown laid over it. The verdict shows on the board alone,
 * as on the web — the right quarter green, a wrong pick red — so there is
 * no "Correct!" line.
 *
 * The corners are rounded only when the board is narrower than the width
 * it is given, in a column or in a session's board pane alike: a board
 * that spans that width has square corners, and the countdown's veil takes
 * the same radius.
 */
export function QuestionBoard({
  question,
  correctQuadrant,
  wrongQuadrant,
  onAnswer,
  disabled,
  countdown = null,
}: QuestionBoardProps) {
  const columnWidth = useContentWidth();
  const maxSize = useBoardSizeLimit(PLAY_BOARD_MAX_SIZE);
  if (!question) return null;
  const radius = maxSize < columnWidth ? STATIC_BOARD_RADIUS : 0;

  return (
    <View style={styles.board}>
      <QuadrantBoard
        orientation={question.orientation}
        correctQuadrant={correctQuadrant}
        wrongQuadrant={wrongQuadrant}
        onQuadrantPress={onAnswer}
        disabled={disabled || countdown !== null}
        maxSize={PLAY_BOARD_MAX_SIZE}
        radius={radius}
      />
      <BoardCountdown countdown={countdown} borderRadius={radius} />
    </View>
  );
}

const styles = StyleSheet.create({
  lead: {
    alignItems: "center",
    gap: spacing.md,
    marginBottom: spacing.md,
  },
  question: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
    textAlign: "center",
    paddingHorizontal: spacing.lg,
  },
  hidden: {
    opacity: 0,
  },
  // Exactly the board's size, so the countdown's veil covers the board and
  // nothing else.
  board: {
    alignSelf: "center",
  },
});
