import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useTranslation } from "react-i18next";
import { replayMoves } from "@blindfold-chess/features/chess-core";
import { moveLineSans } from "@blindfold-chess/features/dojo-guides";

import { StaticBoard } from "../../components";
import { useFenSquares } from "../../components/use-fen-squares";
import {
  borderRadius,
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  touchTarget,
  useTheme,
  withAlpha,
} from "../../theme";

/** The widest the board is drawn, in points. */
const BOARD_MAX_SIZE = 420;

/**
 * An opening's moves on a board the reader steps through: the position the
 * opening reaches is shown first, and the arrows or a tap on a move go to
 * any position on the way, the move just played tinted on its two squares.
 *
 * Every piece is drawn whatever the blindfold preferences say: the board is
 * the operator's picture of the opening, not a question. The moves are the
 * operator's list too (`MobileOpening.pgn`), no member's text; a move the
 * board rejects ends the line there, so the board never shows a position
 * the moves do not reach.
 */
export function OpeningLineBoard({ pgn }: { pgn: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const sans = useMemo(() => moveLineSans(pgn), [pgn]);
  const positions = useMemo(() => replayMoves(sans), [sans]);
  const lastPly = positions.length - 1;
  const [chosen, setChosen] = useState<number | null>(null);
  const ply = Math.min(chosen ?? lastPly, lastPly);
  const position = positions[ply] ?? positions[0];
  const renderSquare = useFenSquares(position.fen);
  const last = position.lastMove;
  const tint = withAlpha(colors.linkPrimary, 0.45);

  const step = (delta: number) =>
    setChosen(Math.min(Math.max(ply + delta, 0), lastPly));

  return (
    <View style={styles.root}>
      <View style={styles.board}>
        <StaticBoard
          maxSize={BOARD_MAX_SIZE}
          horizontalInset={spacing.md * 2}
          renderSquare={renderSquare}
          squareTint={(square) =>
            last && (square === last.from || square === last.to)
              ? tint
              : undefined
          }
          testID="opening-board"
        />
      </View>
      <View style={styles.controls}>
        <StepButton
          icon="chevron-back"
          label={t("common.previous")}
          disabled={ply === 0}
          onPress={() => step(-1)}
          testID="opening-step-back"
        />
        <View style={styles.moves}>
          {sans.slice(0, lastPly).map((san, i) => {
            const selected = ply === i + 1;
            return (
              <View key={i} style={styles.moveGroup}>
                {i % 2 === 0 && (
                  <Text
                    style={[
                      styles.moveNumber,
                      { color: colors.mutedForeground },
                    ]}
                  >
                    {i / 2 + 1}.
                  </Text>
                )}
                <Pressable
                  onPress={() => setChosen(i + 1)}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                  testID={`opening-move-${i + 1}`}
                  style={styles.moveHit}
                >
                  <View
                    style={[
                      styles.move,
                      selected && { backgroundColor: colors.primary },
                    ]}
                  >
                    <Text
                      style={[
                        styles.moveText,
                        {
                          color: selected
                            ? colors.primaryForeground
                            : colors.foreground,
                        },
                      ]}
                    >
                      {san}
                    </Text>
                  </View>
                </Pressable>
              </View>
            );
          })}
        </View>
        <StepButton
          icon="chevron-forward"
          label={t("common.next")}
          disabled={ply === lastPly}
          onPress={() => step(1)}
          testID="opening-step-forward"
        />
      </View>
    </View>
  );
}

function StepButton({
  icon,
  label,
  disabled,
  onPress,
  testID,
}: {
  icon: "chevron-back" | "chevron-forward";
  label: string;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.stepButton,
        disabled && styles.disabled,
        pressed && { backgroundColor: colors.muted },
      ]}
    >
      <Ionicons name={icon} size={22} color={colors.foreground} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.sm,
  },
  board: {
    alignItems: "center",
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  moves: {
    flex: 1,
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
  },
  moveGroup: {
    flexDirection: "row",
    alignItems: "center",
  },
  moveNumber: {
    fontSize: fontSize.sm,
    fontFamily: monoFont,
    marginLeft: spacing.xs,
  },
  // Each move is a 44pt touch cell with the pill drawn inside it; the cells
  // meet edge to edge, so a tap between two moves lands on exactly one.
  moveHit: {
    minWidth: touchTarget.minSize,
    minHeight: touchTarget.minSize,
    alignItems: "center",
    justifyContent: "center",
  },
  move: {
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
  moveText: {
    fontSize: fontSize.sm,
    fontFamily: monoFont,
    fontWeight: fontWeight.medium,
  },
  stepButton: {
    width: touchTarget.minSize,
    height: touchTarget.minSize,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: borderRadius.full,
  },
  disabled: {
    opacity: 0.3,
  },
});
