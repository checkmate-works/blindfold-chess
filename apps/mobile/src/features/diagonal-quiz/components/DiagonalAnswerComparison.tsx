import Ionicons from "@react-native-vector-icons/ionicons";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { DiagonalLineKind } from "@blindfold-chess/features/diagonal-quiz";

import {
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  useTheme,
} from "../../../theme";
import { lineSquares } from "../lib/line-squares";
import { ANTI_DIAGONAL_TINT, DIAGONAL_TINT } from "./DiagonalBoard";

/** What the player entered for the two lines, with each half's grade. */
export type DiagonalAnswer = {
  /** Absent when nothing was answered (the question the time ran out on). */
  diagonal?: string;
  antiDiagonal?: string;
  isDiagonalCorrect: boolean;
  isAntiDiagonalCorrect: boolean;
};

type DiagonalAnswerComparisonProps = {
  correctDiagonal: string;
  correctAntiDiagonal: string;
  /**
   * The player's answer. Absent for a skipped training question, which
   * shows the correct lines alone, with no verdict.
   */
  answer?: DiagonalAnswer;
};

/**
 * The answer to a diagonal-quiz question, as two cards side by side, one
 * per line, used both under a training question and in a challenge
 * result's Problem Details, so the two read the same.
 *
 * Each card is headed by its line's glyph (╱ / ╲) on the tint the board
 * paints that line with, so it is matched to the board above by colour,
 * and a verdict pill. Under it the correct answer is drawn as square chips
 * joined by an arrow ("c1 → h6"; a corner's one-square line is one chip
 * marked as such) and, when the player got the line wrong, their own
 * answer the same way in red, so the two ends can be compared chip for
 * chip. A right answer is not repeated: the pill says it. A line left
 * unanswered (the question the clock ran out on) shows "—" and no pill,
 * since it is neither right nor wrong.
 *
 * It replaced the web's three-column text table, which on a phone read as
 * a page of aligned plain text rather than as part of the app.
 */
export function DiagonalAnswerComparison({
  correctDiagonal,
  correctAntiDiagonal,
  answer,
}: DiagonalAnswerComparisonProps) {
  return (
    <View style={styles.cards}>
      <LineCard
        kind="diagonal"
        correct={correctDiagonal}
        answer={
          answer && {
            value: answer.diagonal,
            isCorrect: answer.isDiagonalCorrect,
          }
        }
      />
      <LineCard
        kind="antiDiagonal"
        correct={correctAntiDiagonal}
        answer={
          answer && {
            value: answer.antiDiagonal,
            isCorrect: answer.isAntiDiagonalCorrect,
          }
        }
      />
    </View>
  );
}

function LineCard({
  kind,
  correct,
  answer,
}: {
  kind: DiagonalLineKind;
  correct: string;
  answer?: { value?: string; isCorrect: boolean };
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const label = t(`diagonalQuiz.board.${kind}`);
  const answered = Boolean(answer?.value);
  const verdict = !answer || !answered ? null : answer.isCorrect;
  const showUserAnswer = answer !== undefined && verdict !== true;

  const correctLabel = t("diagonalQuiz.session.correctAnswerLabel");
  const yourLabel = t("diagonalQuiz.session.yourAnswer");
  const spoken = [
    label,
    `${correctLabel}: ${correct}`,
    showUserAnswer ? `${yourLabel}: ${answer?.value || "—"}` : null,
    verdict === null
      ? null
      : t(verdict ? "practiceResult.correct" : "practiceResult.incorrect"),
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <View
      accessible
      accessibilityLabel={spoken}
      style={[
        styles.card,
        { backgroundColor: colors.page, borderColor: colors.panelBorder },
      ]}
    >
      <View style={styles.header}>
        <View
          style={[
            styles.glyph,
            {
              backgroundColor:
                kind === "diagonal" ? DIAGONAL_TINT : ANTI_DIAGONAL_TINT,
            },
          ]}
        >
          <Text style={[styles.glyphText, { color: colors.foreground }]}>
            {kind === "diagonal" ? "╱" : "╲"}
          </Text>
        </View>
        <Text
          style={[styles.lineLabel, { color: colors.foreground }]}
          numberOfLines={1}
          adjustsFontSizeToFit
          minimumFontScale={0.8}
        >
          {label}
        </Text>
        {verdict !== null && <VerdictPill correct={verdict} />}
      </View>

      <AnswerRow caption={correctLabel} value={correct} tone="correct" />
      {showUserAnswer && (
        <AnswerRow
          caption={yourLabel}
          value={answer?.value}
          tone={answered ? "wrong" : "none"}
        />
      )}
    </View>
  );
}

function VerdictPill({ correct }: { correct: boolean }) {
  const { t } = useTranslation();
  const { feedbackColors } = useTheme();
  const color = correct ? feedbackColors.success : feedbackColors.error;
  return (
    <View
      style={[
        styles.pill,
        {
          backgroundColor: correct
            ? feedbackColors.successSoft
            : feedbackColors.errorSoft,
        },
      ]}
    >
      <Text style={[styles.pillText, { color }]}>
        {t(correct ? "practiceResult.correct" : "practiceResult.incorrect")}
      </Text>
    </View>
  );
}

/**
 * One answer to a line: a caption over its squares. `tone` paints the
 * chips: the correct answer green, a wrong one red, and an answer that was
 * never given is a muted dash instead of chips.
 */
function AnswerRow({
  caption,
  value,
  tone,
}: {
  caption: string;
  value: string | undefined;
  tone: "correct" | "wrong" | "none";
}) {
  const { t } = useTranslation();
  const { colors, feedbackColors } = useTheme();
  const squares = lineSquares(value);

  const chipFill =
    tone === "correct" ? feedbackColors.successSoft : feedbackColors.errorSoft;
  const chipBorder =
    tone === "correct" ? feedbackColors.success : feedbackColors.error;

  return (
    <View style={styles.answer}>
      <Text style={[styles.caption, { color: colors.mutedForeground }]}>
        {caption}
      </Text>
      {tone === "none" || squares.length === 0 ? (
        <Text style={[styles.dash, { color: colors.mutedForeground }]}>—</Text>
      ) : (
        <View style={styles.chips}>
          {squares.map((square, index) => (
            <View key={`${square}-${index}`} style={styles.chipGroup}>
              {index > 0 && (
                <Ionicons
                  name="arrow-forward"
                  size={12}
                  color={colors.mutedForeground}
                />
              )}
              <View
                style={[
                  styles.chip,
                  { backgroundColor: chipFill, borderColor: chipBorder },
                ]}
              >
                <Text style={[styles.chipText, { color: colors.foreground }]}>
                  {square}
                </Text>
              </View>
            </View>
          ))}
          {squares.length === 1 && (
            <Text style={[styles.single, { color: colors.mutedForeground }]}>
              {t("diagonalQuiz.session.singleSquare")}
            </Text>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cards: {
    flexDirection: "row",
    gap: spacing.sm,
    width: "100%",
    maxWidth: 360,
    alignSelf: "center",
  },
  card: {
    flex: 1,
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.sm + 4,
    gap: spacing.sm,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  glyph: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
  },
  glyphText: {
    fontSize: fontSize.sm,
    lineHeight: 16,
    fontWeight: fontWeight.bold,
  },
  lineLabel: {
    flex: 1,
    fontSize: fontSize.sm,
    lineHeight: 20,
    fontWeight: fontWeight.bold,
  },
  pill: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  pillText: {
    fontSize: fontSize.xs,
    lineHeight: 16,
    fontWeight: fontWeight.bold,
  },
  answer: {
    gap: 4,
  },
  caption: {
    fontSize: fontSize.xs,
    lineHeight: 16,
    fontWeight: fontWeight.medium,
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 4,
  },
  chipGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  chip: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  chipText: {
    fontFamily: monoFont,
    fontSize: fontSize.md,
    lineHeight: 20,
    fontWeight: fontWeight.semibold,
  },
  single: {
    fontSize: fontSize.xs,
    lineHeight: 16,
  },
  dash: {
    fontSize: fontSize.md,
    lineHeight: 28,
  },
});
