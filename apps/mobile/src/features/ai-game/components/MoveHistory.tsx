import { Pressable, View, Text, StyleSheet } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import {
  fullmoveNumberFromFen,
  isBlackToMoveFromFen,
} from "@blindfold-chess/features/chess-core/fen";
import { formatMovesToPgn } from "@blindfold-chess/features/chess-core/pgn-format";
import type { AlgebraicNotation } from "@blindfold-chess/types";

import { useFontScale } from "../../../layout";
import {
  useTheme,
  fontSize,
  fontWeight,
  spacing,
  borderRadius,
  monoFont,
  touchTarget,
} from "../../../theme";

/**
 * The move-number column at the default text size, grown by the system
 * font scale where it is drawn. A fixed 48pt cut or wrapped "100." at the
 * largest sizes; a `minWidth` would let a row whose number outgrew it push
 * its moves right of the others'. Scaling the one width keeps every row's
 * moves on the same edge.
 */
const MOVE_NUMBER_WIDTH = 48;

/**
 * A mark drawn after a move (`MoveHistory`'s `moveMark`): an Ionicons glyph
 * in a theme colour, and the words a screen reader says after the move for
 * it ("e4, has comments"), since the glyph alone says nothing when read out.
 */
export type MoveMark = {
  readonly icon: keyof typeof Ionicons.glyphMap;
  /** A colour from `useTheme().colors`. */
  readonly color: string;
  readonly label: string;
};

/** The mark's glyph: about the move text's cap height, so the row keeps its height. */
const MOVE_MARK_SIZE = 14;

type MoveHistoryProps = {
  moves: AlgebraicNotation[];
  /** The game's starting position; the standard position when absent. */
  startingFen?: string;
  /**
   * The move marked as the one on the board, by index into `moves`; -1 for
   * none (the starting position). The latest move when absent.
   */
  selectedIndex?: number;
  /** Makes each move a button that reports its index into `moves`. */
  onMovePress?: (index: number) => void;
  /** A dot before the move in this colour, or none for `undefined`. */
  markColor?: (index: number) => string | undefined;
  /**
   * A glyph after the move, or none for `undefined`: a second, independent
   * mark beside `markColor`'s dot (a published game marks the moves that
   * have comments with it, while the dots keep saying which moves took
   * aid). After the move and a glyph rather than a dot, so the two never
   * read as one another, which another colour of dot before the move would.
   * Absent, the list draws as it did without it.
   */
  moveMark?: (index: number) => MoveMark | undefined;
};

/**
 * The game so far as a scoresheet: one row per move number, White's move
 * then Black's, the latest one marked.
 *
 * It is drawn only inside the session's moves sheet, never on the session
 * screen itself: a move list in view the whole time is a picture of the
 * game to read back, which is exactly what blindfold play takes away. The
 * player opens it on purpose, as they would peek at the board. A recall's
 * result, where the game has been recalled to the end, draws it in the
 * open with `onMovePress` to step its board to a move.
 */
export function MoveHistory({
  moves,
  startingFen,
  selectedIndex,
  onMovePress,
  markColor,
  moveMark,
}: MoveHistoryProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const fontScale = useFontScale();

  if (moves.length === 0) {
    return (
      <Text style={[styles.emptyText, { color: colors.mutedForeground }]}>
        {t("aiGame.session.noMoves")}
      </Text>
    );
  }

  // Numbered from the starting position: a game set up with Black to move
  // at move 24 opens with "24. ... <move>", not "1.".
  const movePairs = startingFen
    ? formatMovesToPgn(
        moves,
        isBlackToMoveFromFen(startingFen),
        fullmoveNumberFromFen(startingFen),
      )
    : formatMovesToPgn(moves, false, 1);

  const marked = selectedIndex ?? moves.length - 1;

  const moveCell = (move: string | undefined, index: number | undefined) => {
    const selected = index !== undefined && index === marked;
    const dot = index === undefined ? undefined : markColor?.(index);
    const mark = index === undefined ? undefined : moveMark?.(index);
    // Read out as the move, then what its mark stands for; the glyph itself
    // is hidden from the screen reader.
    const label =
      mark && move !== undefined ? `${move}, ${mark.label}` : undefined;
    const text = (
      <View
        style={styles.moveContent}
        accessible={!onMovePress && label !== undefined ? true : undefined}
        accessibilityLabel={!onMovePress ? label : undefined}
      >
        {markColor && (
          <View
            style={[styles.markDot, { backgroundColor: dot ?? "transparent" }]}
          />
        )}
        <Text
          style={[
            styles.moveText,
            {
              color: colors.foreground,
              backgroundColor: selected ? colors.accent : "transparent",
            },
          ]}
        >
          {move ?? "…"}
        </Text>
        {mark && (
          <View
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            testID={`move-history-mark-${index}`}
          >
            <Ionicons
              name={mark.icon}
              size={MOVE_MARK_SIZE}
              color={mark.color}
            />
          </View>
        )}
      </View>
    );
    return (
      <View style={styles.moveCell}>
        {onMovePress && index !== undefined ? (
          <Pressable
            onPress={() => onMovePress(index)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            accessibilityLabel={label}
            style={styles.movePressable}
          >
            {text}
          </Pressable>
        ) : (
          text
        )}
      </View>
    );
  };

  return (
    <View testID="move-history">
      {movePairs.map((pair, i) => (
        <View
          key={pair.moveNumber}
          style={[
            styles.row,
            onMovePress && styles.pressableRow,
            i > 0 && {
              borderTopWidth: StyleSheet.hairlineWidth,
              borderTopColor: colors.rowSeparator,
            },
          ]}
        >
          <Text
            style={[
              styles.moveNumber,
              {
                width: MOVE_NUMBER_WIDTH * Math.max(fontScale, 1),
                color: colors.mutedForeground,
              },
            ]}
          >
            {pair.moveNumber}.
          </Text>
          {moveCell(pair.whiteMove, pair.whiteMoveIndex)}
          {pair.blackMove ? (
            moveCell(pair.blackMove, pair.blackMoveIndex)
          ) : (
            <View style={styles.moveCell} />
          )}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  emptyText: {
    fontSize: fontSize.md,
    textAlign: "center",
    paddingVertical: spacing.lg,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
  // With moves to press, each move is a 44pt-tall button that fills the row
  // by itself, so the row drops its padding: rows of buttons stacked with
  // only a hairline between them must not reach into each other, which a
  // `hitSlop` around a text-sized button would.
  pressableRow: {
    paddingVertical: 0,
  },
  // Its width is set where it is drawn: MOVE_NUMBER_WIDTH, scaled.
  moveNumber: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
    fontVariant: ["tabular-nums"],
  },
  moveCell: {
    flex: 1,
    alignItems: "flex-start",
  },
  // Spans the whole half-row, so the tap lands on the move anywhere in its
  // column, not only on the few points its text covers.
  movePressable: {
    alignSelf: "stretch",
    minHeight: touchTarget.minSize,
    justifyContent: "center",
  },
  moveContent: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  markDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  moveText: {
    fontSize: fontSize.md,
    fontFamily: monoFont,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: borderRadius.sm,
  },
});
