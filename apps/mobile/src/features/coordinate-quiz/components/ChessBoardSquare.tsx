import { memo } from "react";
import { TouchableOpacity, StyleSheet } from "react-native";
import { boardThemeColors } from "@blindfold-chess/ui";
import type { BoardTheme } from "@blindfold-chess/types";
import { computeSquareColor } from "@blindfold-chess/features/coordinate-quiz";

import { useTheme, touchTarget } from "../../../theme";
import type { Square } from "../lib/types";

/**
 * What a square shows after an answer: the square the player pressed
 * (`correct` / `incorrect`) and the question's square (`target`).
 */
export type SquareHighlight = "correct" | "incorrect" | "target";

type ChessBoardSquareProps = {
  square: Square;
  onPress: (square: Square) => void;
  highlight: SquareHighlight | undefined;
  boardTheme: BoardTheme;
  disabled: boolean;
  size: number;
};

export const ChessBoardSquare = memo(function ChessBoardSquare({
  square,
  onPress,
  highlight,
  boardTheme,
  disabled,
  size,
}: ChessBoardSquareProps) {
  const { colors, chessColors } = useTheme();
  const theme = boardThemeColors[boardTheme];

  const backgroundColor =
    highlight === "correct"
      ? colors.success
      : highlight === "incorrect"
        ? colors.destructive
        : highlight === "target"
          ? chessColors.boardTarget
          : computeSquareColor(square) === "light"
            ? theme.light
            : theme.dark;

  return (
    <TouchableOpacity
      onPress={() => onPress(square)}
      disabled={disabled}
      activeOpacity={0.7}
      accessibilityLabel={square}
      style={[
        styles.square,
        { width: size, height: size, backgroundColor },
        highlight === "target" && {
          borderWidth: 2,
          borderColor: chessColors.boardTargetRing,
        },
      ]}
    />
  );
});

const styles = StyleSheet.create({
  square: {
    minWidth: touchTarget.minSize,
    minHeight: touchTarget.minSize,
  },
});
