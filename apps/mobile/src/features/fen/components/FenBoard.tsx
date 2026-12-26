import { memo, useMemo, type ReactNode } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import {
  fenToBoardFlat,
  squareToBoardIndex,
} from "@blindfold-chess/features/chess-core/fen";
import { boardAxes, isLightSquare } from "@blindfold-chess/features/common";
import { ChessPieceIcon } from "@blindfold-chess/icons";
import type { PieceColor, PieceType } from "@blindfold-chess/icons";
import { boardThemeColors } from "@blindfold-chess/ui";

import { useBoardSizeLimit, useContentWidth } from "../../../layout";
import { useGamePreferences } from "../../../lib/game-preferences";
import { spacing, fontSize } from "../../../theme";

type FenBoardProps = {
  fen: string;
  flipped?: boolean;
  /** Tapping a square calls this; omitted, the board is read-only. */
  onSquarePress?: (square: string) => void;
  /**
   * Largest edge in points; the board also never exceeds the width of the
   * screen's content column.
   */
  maxSize?: number;
  /**
   * Width taken off the content column's width before sizing, for a board
   * inside a padded panel. Defaults to the screen's own 24pt padding on both
   * sides.
   */
  horizontalInset?: number;
  /**
   * A colour laid over a square (the result's correct / wrong / missing
   * marks), by square name. Undefined leaves the square plain.
   */
  squareTint?: (square: string) => string | undefined;
  /**
   * Draws the coordinate letters regardless of the player's preference;
   * false hides them (the result's small side-by-side boards, as the web's).
   */
  showCoordinates?: boolean;
  /**
   * Drawn over the squares, given the board's size in points: marks that
   * span more than one square. It takes no taps; the squares under it do.
   */
  renderOverlay?: (boardSize: number) => ReactNode;
};

/**
 * A board drawn from a FEN that can take taps on any square — the FEN
 * drill's recreation board, and (without `onSquarePress`) its preview and
 * comparison boards.
 *
 * The AI-game `ChessBoard` plays legal moves and applies the blindfold
 * piece rules, and the knight-tour board draws one knight; neither places
 * arbitrary pieces, so this is its own component. Theme and coordinates
 * come from the player's global board preferences like the other boards.
 */
export function FenBoard({
  fen,
  flipped = false,
  onSquarePress,
  maxSize = 400,
  horizontalInset = spacing.lg * 2,
  squareTint,
  showCoordinates,
  renderOverlay,
}: FenBoardProps) {
  const { preferences } = useGamePreferences();
  const columnWidth = useContentWidth();
  const boardSize = Math.min(
    columnWidth - horizontalInset,
    useBoardSizeLimit(maxSize),
  );
  const coordinates = showCoordinates ?? preferences.showCoordinates;
  const squareSize = boardSize / 8;
  const theme = boardThemeColors[preferences.boardTheme];

  // a8-first, rank by rank — the order DISPLAY_RANKS × FILES walks.
  const pieces = useMemo(() => fenToBoardFlat(fen), [fen]);
  const { files, ranks } = boardAxes(flipped);

  return (
    <View style={[styles.container, { width: boardSize, height: boardSize }]}>
      {ranks.map((rank, rowIndex) => (
        <View key={rank} style={styles.row}>
          {files.map((file, colIndex) => {
            const square = `${file}${rank}`;
            const index = squareToBoardIndex(square);
            const light = isLightSquare(colIndex, rowIndex);
            return (
              <BoardSquare
                key={square}
                square={square}
                piece={index === null ? "" : (pieces[index] ?? "")}
                size={squareSize}
                background={light ? theme.light : theme.dark}
                labelColor={light ? theme.lightText : theme.darkText}
                tint={squareTint?.(square)}
                rankLabel={coordinates && colIndex === 0 ? String(rank) : null}
                fileLabel={coordinates && rowIndex === 7 ? file : null}
                onPress={onSquarePress}
              />
            );
          })}
        </View>
      ))}
      {renderOverlay && (
        <View pointerEvents="none" style={StyleSheet.absoluteFill}>
          {renderOverlay(boardSize)}
        </View>
      )}
    </View>
  );
}

type BoardSquareProps = {
  square: string;
  /** FEN piece letter, or "" for an empty square. */
  piece: string;
  size: number;
  background: string;
  labelColor: string;
  tint?: string;
  rankLabel: string | null;
  fileLabel: string | null;
  onPress?: (square: string) => void;
};

const BoardSquare = memo(function BoardSquare({
  square,
  piece,
  size,
  background,
  labelColor,
  tint,
  rankLabel,
  fileLabel,
  onPress,
}: BoardSquareProps) {
  const lower = piece.toLowerCase();
  return (
    <TouchableOpacity
      onPress={() => onPress?.(square)}
      disabled={!onPress}
      activeOpacity={0.6}
      accessibilityLabel={piece ? `${square} ${piece}` : square}
      style={[
        styles.square,
        { width: size, height: size, backgroundColor: background },
      ]}
    >
      {piece !== "" && (
        <ChessPieceIcon
          type={lower as PieceType}
          color={(piece === lower ? "b" : "w") as PieceColor}
          size={size * 0.8}
        />
      )}
      {/* Over the piece, as the web's overlay is. */}
      {tint !== undefined && (
        <View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, { backgroundColor: tint }]}
        />
      )}
      {rankLabel !== null && (
        <Text style={[styles.rankLabel, { color: labelColor }]}>
          {rankLabel}
        </Text>
      )}
      {fileLabel !== null && (
        <Text style={[styles.fileLabel, { color: labelColor }]}>
          {fileLabel}
        </Text>
      )}
    </TouchableOpacity>
  );
});

const styles = StyleSheet.create({
  // The web's `rounded-md`.
  container: {
    alignSelf: "center",
    borderRadius: 6,
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    flex: 1,
  },
  square: {
    alignItems: "center",
    justifyContent: "center",
  },
  rankLabel: {
    position: "absolute",
    top: 1,
    left: 2,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
  fileLabel: {
    position: "absolute",
    bottom: 1,
    right: 2,
    fontSize: fontSize.xs,
    fontWeight: "600",
  },
});
