import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { Square } from "@blindfold-chess/types";

import { StaticBoard } from "../../components/StaticBoard";
import { useFenSquares } from "../../components/use-fen-squares";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
  withAlpha,
} from "../../theme";
import { BoardAnnotationLayer } from "../chunks/BoardAnnotationLayer";
import type { BoardAnnotations } from "../chunks/chunks-api";

/** The board's side in a card, large enough to make the position out. */
const BOARD_SIZE = 96;

/** What the card's board shows: a position, or an empty board with one square marked. */
export type TimelineBoard =
  | {
      readonly fen: string;
      /** Seen from Black's side. */
      readonly flipped?: boolean;
      /** Drawn from White's side only, so not with `flipped`. */
      readonly annotations?: BoardAnnotations;
    }
  | { readonly square: string };

/**
 * What a timeline item is about, as a bordered card under its head: the
 * board at its leading edge when there is one to show, the title, and a few
 * lines of facts. The whole card is one button that opens the content's page.
 */
export function TimelineCard({
  board,
  icon,
  title,
  lines = [],
  accessibilityLabel,
  onPress,
  testID,
}: {
  readonly board?: TimelineBoard;
  /** Drawn before the title. */
  readonly icon?: ReactNode;
  readonly title: string;
  readonly lines?: readonly string[];
  /** The title and the lines when absent. */
  readonly accessibilityLabel?: string;
  readonly onPress: () => void;
  readonly testID: string;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? [title, ...lines].join(", ")}
      testID={testID}
      style={({ pressed }) => [
        styles.card,
        {
          borderColor: colors.panelBorder,
          backgroundColor: pressed ? colors.muted : "transparent",
        },
      ]}
    >
      {board === undefined ? null : (
        <View style={styles.board}>
          {"square" in board ? (
            <SquareBoard square={board.square} />
          ) : (
            <PositionBoard {...board} />
          )}
        </View>
      )}
      <View style={styles.texts}>
        <View style={styles.titleLine}>
          {icon}
          <Text
            style={[styles.title, { color: colors.foreground }]}
            numberOfLines={2}
          >
            {title}
          </Text>
        </View>
        {lines.map((line) => (
          <Text
            key={line}
            style={[styles.line, { color: colors.mutedForeground }]}
            numberOfLines={2}
          >
            {line}
          </Text>
        ))}
      </View>
    </Pressable>
  );
}

const CARD_BOARD = {
  maxSize: BOARD_SIZE,
  horizontalInset: 0,
  showCoordinates: false,
  radius: borderRadius.sm,
} as const;

function PositionBoard({
  fen,
  flipped,
  annotations,
}: Extract<TimelineBoard, { fen: string }>) {
  const renderSquare = useFenSquares(fen);
  return (
    <StaticBoard
      {...CARD_BOARD}
      flipped={flipped}
      renderSquare={renderSquare}
      renderOverlay={
        annotations
          ? (size) => (
              <BoardAnnotationLayer annotations={annotations} size={size} />
            )
          : undefined
      }
    />
  );
}

function SquareBoard({ square: marked }: { square: string }) {
  const { colors } = useTheme();
  const tint = withAlpha(colors.linkPrimary, 0.8);
  return (
    <StaticBoard
      {...CARD_BOARD}
      squareTint={(square: Square) => (square === marked ? tint : undefined)}
    />
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: touchTarget.actionSize,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
  },
  // Inset, so that beside a text taller than the board it still sits evenly
  // rather than hanging off the card's edge.
  board: {
    paddingLeft: spacing.sm,
    paddingVertical: spacing.sm,
  },
  texts: {
    flex: 1,
    gap: spacing.xs,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  title: {
    flexShrink: 1,
    fontSize: fontSize.md,
    lineHeight: 22,
    fontWeight: fontWeight.semibold,
  },
  line: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
