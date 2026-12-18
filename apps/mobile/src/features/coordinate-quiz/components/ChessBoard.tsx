import { useMemo } from "react";
import { View, StyleSheet } from "react-native";
import {
  STARTING_POSITION_PIECES,
  coordinatesToSquare,
} from "@blindfold-chess/features/coordinate-quiz";
import type { ResolvedBoardOrientation } from "@blindfold-chess/types";

import { useBoardSizeLimit, useContentWidth } from "../../../layout";
import { useGamePreferences } from "../../../lib/game-preferences";
import { borderRadius } from "../../../theme";
import type { Square } from "../lib/types";
import { ChessBoardSquare } from "./ChessBoardSquare";
import type { SquareHighlight } from "./ChessBoardSquare";

/**
 * The web board's `max-w-md`. A phone's content column is narrower, so the
 * board spans it edge to edge with square corners, as the web's does below
 * its `sm` breakpoint; in a wider column it stops here and rounds its
 * corners.
 */
const MAX_BOARD_SIZE = 448;

type ChessBoardProps = {
  orientation: ResolvedBoardOrientation;
  highlights: Partial<Record<Square, SquareHighlight>>;
  onSquarePress: (square: Square) => void;
  disabled: boolean;
  /** Draws the starting position's pieces faintly on their squares. */
  showStartingPosition: boolean;
};

/**
 * The coordinate-less 8×8 board, in the player's board theme. Each square is
 * named from its place and the orientation, and a backdrop piece is looked
 * up by that name, so the pieces follow the board when it is turned to Black.
 */
export function ChessBoard({
  orientation,
  highlights,
  onSquarePress,
  disabled,
  showStartingPosition,
}: ChessBoardProps) {
  const columnWidth = useContentWidth();
  const { preferences } = useGamePreferences();
  const boardSize = Math.min(columnWidth, useBoardSizeLimit(MAX_BOARD_SIZE));
  const squareSize = boardSize / 8;
  const rounded = boardSize < columnWidth;

  const boardRows = useMemo(
    () =>
      Array.from({ length: 8 }, (_, rank) => (
        <View key={rank} style={styles.row}>
          {Array.from({ length: 8 }, (_, file) => {
            const square = coordinatesToSquare(file, rank, orientation);
            return (
              <ChessBoardSquare
                key={square}
                square={square}
                onPress={onSquarePress}
                highlight={highlights[square]}
                boardTheme={preferences.boardTheme}
                disabled={disabled}
                size={squareSize}
                piece={
                  showStartingPosition
                    ? STARTING_POSITION_PIECES[square]
                    : undefined
                }
              />
            );
          })}
        </View>
      )),
    [
      orientation,
      highlights,
      preferences.boardTheme,
      disabled,
      squareSize,
      onSquarePress,
      showStartingPosition,
    ],
  );

  return (
    <View
      style={[
        styles.container,
        {
          width: boardSize,
          height: boardSize,
          borderRadius: rounded ? borderRadius.md : 0,
        },
      ]}
    >
      {boardRows}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignSelf: "center",
    overflow: "hidden",
  },
  row: {
    flexDirection: "row",
    flex: 1,
  },
});
