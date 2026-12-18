import { memo } from "react";
import { TouchableOpacity, StyleSheet, View } from "react-native";
import { ChessPieceIcon } from "@blindfold-chess/icons";
import { boardThemeColors } from "@blindfold-chess/ui";
import type { BoardTheme } from "@blindfold-chess/types";
import { computeSquareColor } from "@blindfold-chess/features/coordinate-quiz";
import type { StartingPiece } from "@blindfold-chess/features/coordinate-quiz";

import { useTheme, touchTarget } from "../../../theme";
import type { Square } from "../lib/types";

/**
 * What a square shows after an answer: the square the player pressed
 * (`correct` / `incorrect`) and the question's square (`target`).
 */
export type SquareHighlight = "correct" | "incorrect" | "target";

/**
 * How strongly a backdrop piece is drawn: faint enough that the square's
 * colour and the right/wrong highlight still read through it, as on the web.
 */
const BACKDROP_PIECE_OPACITY = 0.4;
/** The piece's share of its square's side, leaving a thin margin around it. */
const BACKDROP_PIECE_SCALE = 0.92;

type ChessBoardSquareProps = {
  square: Square;
  onPress: (square: Square) => void;
  highlight: SquareHighlight | undefined;
  boardTheme: BoardTheme;
  disabled: boolean;
  size: number;
  /**
   * A piece drawn faintly on the square as a backdrop (training's "Show
   * starting position"). It takes no touches, so the press still lands on
   * the square, and it stays through the highlight.
   */
  piece?: StartingPiece;
};

export const ChessBoardSquare = memo(function ChessBoardSquare({
  square,
  onPress,
  highlight,
  boardTheme,
  disabled,
  size,
  piece,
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
    >
      {piece && (
        <View
          pointerEvents="none"
          style={styles.piece}
          testID={`starting-piece-${square}`}
        >
          <ChessPieceIcon
            type={piece.type}
            color={piece.color}
            size={size * BACKDROP_PIECE_SCALE}
          />
        </View>
      )}
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  square: {
    minWidth: touchTarget.minSize,
    minHeight: touchTarget.minSize,
  },
  piece: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    opacity: BACKDROP_PIECE_OPACITY,
  },
});
