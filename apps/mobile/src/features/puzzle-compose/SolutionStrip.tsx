import { useRef } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ScrollViewInstance } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import {
  fullmoveNumberFromFen,
  isBlackToMoveFromFen,
} from "@blindfold-chess/features/chess-core";
import type { PositionDraftSolutionMove } from "@blindfold-chess/features/position-draft";
import { MAX_SOLUTION_MOVES } from "@blindfold-chess/features/puzzle";

import { Button } from "../../components/Button";
import { useFontScale } from "../../layout/use-font-scale";
import { useLiveRegion } from "../../lib/live-region";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";
import { composeErrorKey } from "./compose-validation";
import { isSolutionPlayable, solutionEnd } from "./solution-line";

const MOVES_LINE_HEIGHT = 22;
const CAPTION_LINE_HEIGHT = 16;

/**
 * Each move of the solution with the number it is read by: "1. Qh5+" for
 * White's and "1… Ke7" for Black's. The numbers go on from the position's
 * own move number, as they do where the solved puzzle is shown.
 */
export function numberedSolutionMoves(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
): string[] {
  const start = fullmoveNumberFromFen(fen);
  const offset = isBlackToMoveFromFen(fen) ? 1 : 0;
  return solution.map(({ san }, index) => {
    const ply = index + offset;
    const number = start + Math.floor(ply / 2);
    return ply % 2 === 0 ? `${number}. ${san}` : `${number}… ${san}`;
  });
}

/** The solution as one line, where a move after White's needs no number. */
function solutionText(
  fen: string,
  solution: readonly PositionDraftSolutionMove[],
): string {
  const offset = isBlackToMoveFromFen(fen) ? 1 : 0;
  return numberedSolutionMoves(fen, solution)
    .map((move, index) =>
      index > 0 && (index + offset) % 2 === 1 ? solution[index].san : move,
    )
    .join(" ");
}

/**
 * Solution Strip (正解手順の帯): the solution entered so far, on one row under
 * the board, with how many moves it has, "take back one move" and the way to
 * the notes.
 *
 * One row and not a list with a note field per move, as the web has it: the
 * board and the move input take nearly the whole height of a phone. A line
 * too long for the row scrolls sideways and shows its end, since the next
 * move is played there.
 *
 * Why no further move can be entered (or that the line cannot be played,
 * which a draft written elsewhere may hold) is said on a second, smaller
 * line. The row is tall enough for both from the start, so the controls
 * under it stay where they are when that line appears.
 */
export function SolutionStrip({
  fen,
  solution,
  onTakeBack,
  onOpenNotes,
}: {
  /** The puzzle's starting position. */
  fen: string;
  solution: readonly PositionDraftSolutionMove[];
  onTakeBack: () => void;
  onOpenNotes: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const fontScale = useFontScale();
  const scroll = useRef<ScrollViewInstance>(null);

  const end = solutionEnd(fen, solution);
  const playable = isSolutionPlayable(fen, solution);
  // puzzleCompose.solution.end.{checkmate,noMoves,full}
  const caption = !playable
    ? t(composeErrorKey("solutionInvalid"))
    : end === "open"
      ? null
      : t(`puzzleCompose.solution.end.${end}`, { max: MAX_SOLUTION_MOVES });
  const liveRegion = useLiveRegion(caption);
  const empty = solution.length === 0;

  return (
    <View
      style={[
        styles.row,
        {
          minHeight: Math.max(
            touchTarget.actionSize,
            (MOVES_LINE_HEIGHT + CAPTION_LINE_HEIGHT) * fontScale,
          ),
        },
      ]}
      testID="solution-strip"
    >
      <View style={styles.line}>
        {empty ? (
          <Text style={[styles.empty, { color: colors.mutedForeground }]}>
            {t("puzzleCompose.solution.empty")}
          </Text>
        ) : (
          <ScrollView
            ref={scroll}
            horizontal
            showsHorizontalScrollIndicator={false}
            onContentSizeChange={() =>
              scroll.current?.scrollToEnd({ animated: false })
            }
          >
            <Text
              style={[styles.moves, { color: colors.foreground }]}
              testID="solution-moves"
            >
              {solutionText(fen, solution)}
            </Text>
          </ScrollView>
        )}
        {/* Mounted without a caption too: Android reads out only what
            changes inside a region that is already there. */}
        <View {...liveRegion}>
          {caption !== null && (
            <Text
              style={[
                styles.caption,
                {
                  color: playable ? colors.mutedForeground : colors.destructive,
                },
              ]}
              testID="solution-caption"
            >
              {caption}
            </Text>
          )}
        </View>
      </View>
      <Text
        accessibilityLabel={t("puzzleCompose.solution.countLabel", {
          moves: solution.length,
          max: MAX_SOLUTION_MOVES,
        })}
        style={[styles.count, { color: colors.mutedForeground }]}
        testID="solution-count"
      >
        {`${solution.length} / ${MAX_SOLUTION_MOVES}`}
      </Text>
      {/* With no move there is nothing to take back or annotate, and the
          room goes to the sentence that says how to begin. */}
      {!empty && (
        <>
          <Pressable
            onPress={onTakeBack}
            accessibilityRole="button"
            accessibilityLabel={t("puzzleCompose.solution.takeBack")}
            testID="solution-take-back"
            style={({ pressed }) => [
              styles.takeBack,
              { backgroundColor: pressed ? colors.muted : "transparent" },
            ]}
          >
            <Ionicons name="arrow-undo" size={20} color={colors.foreground} />
          </Pressable>
          <Button
            title={t("puzzleCompose.solution.notes")}
            onPress={onOpenNotes}
            variant="ghost"
            size="sm"
            style={styles.notes}
            testID="solution-notes"
          />
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  line: {
    flex: 1,
    minWidth: 0,
  },
  empty: {
    fontSize: fontSize.sm,
    lineHeight: 19,
  },
  moves: {
    fontSize: fontSize.md,
    lineHeight: MOVES_LINE_HEIGHT,
    fontWeight: fontWeight.semibold,
  },
  caption: {
    fontSize: fontSize.xs,
    lineHeight: CAPTION_LINE_HEIGHT,
  },
  count: {
    fontSize: fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
  takeBack: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.button,
    alignItems: "center",
    justifyContent: "center",
  },
  // The row's width belongs to the moves; the label's own width still
  // reaches the touch target.
  notes: {
    paddingHorizontal: spacing.sm,
    minWidth: touchTarget.actionSize,
  },
});
