import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { boardAxes } from "@blindfold-chess/features/common";
import type { Square } from "@blindfold-chess/types";

import { StaticBoard } from "../../components";
import { spacing, useTheme, withAlpha } from "../../theme";

/** The widest the board is drawn, in points. */
const BOARD_MAX_SIZE = 420;

/**
 * The board a square's topic is chosen from, and, with `selected`, the
 * small picture of where that square is: an empty board from White's side
 * with its coordinates, the chosen square tinted.
 *
 * With `onSelect` every square is a button named by its coordinate, laid
 * over the board (`StaticBoard`'s squares take no tap themselves). A square
 * is an eighth of the board's width, about 43pt on the narrowest phone: the
 * 64 targets tile the board with no gap, so none can grow toward a
 * neighbour.
 */
export function SquarePickerBoard({
  selected,
  onSelect,
  maxSize = BOARD_MAX_SIZE,
}: {
  selected?: string;
  onSelect?: (square: Square) => void;
  maxSize?: number;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { files, ranks } = boardAxes(false);
  const tint = withAlpha(colors.linkPrimary, 0.55);
  return (
    <View style={styles.board}>
      <StaticBoard
        maxSize={maxSize}
        horizontalInset={spacing.md * 2}
        squareTint={(square) => (square === selected ? tint : undefined)}
        renderOverlay={
          onSelect
            ? () => (
                <View style={StyleSheet.absoluteFill}>
                  {ranks.map((rank) => (
                    <View key={rank} style={styles.row}>
                      {files.map((file) => {
                        const square: Square = `${file}${rank}`;
                        return (
                          <Pressable
                            key={square}
                            onPress={() => onSelect(square)}
                            accessibilityRole="button"
                            accessibilityLabel={t("topics.squareTopic", {
                              square,
                            })}
                            testID={`topic-square-${square}`}
                            style={({ pressed }) => [
                              styles.square,
                              pressed && { backgroundColor: tint },
                            ]}
                          />
                        );
                      })}
                    </View>
                  ))}
                </View>
              )
            : undefined
        }
        testID="topic-square-board"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  board: {
    alignItems: "center",
  },
  row: {
    flex: 1,
    flexDirection: "row",
  },
  square: {
    flex: 1,
  },
});
