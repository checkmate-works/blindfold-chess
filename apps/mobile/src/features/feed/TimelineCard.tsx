import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { StaticBoard } from "../../components/StaticBoard";
import { useFenSquares } from "../../components/use-fen-squares";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";

/** The board's side in a card, large enough to make the position out. */
const BOARD_SIZE = 96;

/**
 * What a timeline item is about, as a bordered card under its head: the
 * board at its leading edge when there is a position, the title, and a few
 * lines of facts. The whole card is one button that opens the content's page.
 */
export function TimelineCard({
  fen,
  icon,
  title,
  lines = [],
  accessibilityLabel,
  onPress,
  testID,
}: {
  readonly fen?: string;
  /** Drawn before the title of a card that has no board. */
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
      {fen === undefined ? null : <CardBoard fen={fen} />}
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

function CardBoard({ fen }: { fen: string }) {
  const renderSquare = useFenSquares(fen);
  return (
    <StaticBoard
      maxSize={BOARD_SIZE}
      horizontalInset={0}
      showCoordinates={false}
      radius={0}
      renderSquare={renderSquare}
    />
  );
}

const styles = StyleSheet.create({
  // `overflow` rounds the board's outer corners with the card's.
  card: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: touchTarget.actionSize,
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    overflow: "hidden",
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
