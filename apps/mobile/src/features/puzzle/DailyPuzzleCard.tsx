import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import {
  Button,
  Card,
  SkeletonBlock,
  SkeletonText,
  StaticBoard,
  STATIC_BOARD_RADIUS,
} from "../../components";
import { useFenSquares } from "../../components/use-fen-squares";
import {
  borderRadius,
  controlSize,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../theme";
import { type PuzzleSummary } from "./puzzles-api";
import { usePuzzleList } from "./use-puzzle-list";

/** The board's side, in points: the web's compact card (`w-32`). */
const BOARD_SIZE = 128;

/**
 * On no screen for now: it was taken off home when the timeline became all of
 * a member's home, and is kept for the place it is to get next. The puzzle
 * list draws the same card from its own read (`DailyPuzzleContent`).
 *
 * The "Daily Puzzle" — the web dashboard's card of the same name:
 * the day's board on the left, the caption, the puzzle's title and side to
 * move, and a button into the puzzle's page (`practice/puzzle/[id]`, the
 * same page the puzzle list opens).
 *
 * The puzzle is the one `GET /puzzles` names as `daily`, so the app and the
 * web show the same puzzle on the same day. It is read again whenever its
 * tab comes into focus, since the server's pick changes at the UTC
 * date's turn and the tab can stay mounted across it.
 *
 * The last good answer is kept on the device (`usePuzzleList`), so the card
 * is in place on the first frame after the first launch. Before any answer
 * is known it draws `DailyPuzzleSkeleton`, the card's own shape, so the
 * sections below do not jump down when the puzzle arrives.
 *
 * Renders nothing when the request fails with nothing kept, or when the
 * server has no daily puzzle (an empty pool) — the web's card also simply
 * vanishes then. A card that says "could not load" would only stand between
 * the player and the rest of the tab; the puzzle list in the practice tab is
 * where a failed load is reported.
 */
export function DailyPuzzleCard() {
  const { state } = usePuzzleList();
  if (state.status === "loading") return <DailyPuzzleSkeleton />;
  if (state.status === "failed" || !state.value.daily) return null;
  return <DailyPuzzleContent puzzle={state.value.daily} />;
}

/**
 * The Daily Puzzle card's placeholder: the same frame, the board's square
 * and the button's size, with bars for the caption, title and side to move.
 */
export function DailyPuzzleSkeleton() {
  return (
    <Card padding="none" style={styles.card}>
      <SkeletonBlock
        width={BOARD_SIZE}
        height={BOARD_SIZE}
        radius={STATIC_BOARD_RADIUS}
      />
      <View style={styles.body}>
        <View style={styles.text}>
          <SkeletonText width="40%" lineHeight={16} />
          {/* The title wraps to its two lines on a phone more often than not. */}
          <View>
            <SkeletonText width="85%" lineHeight={20} />
            <SkeletonText width="60%" lineHeight={20} />
          </View>
          <SkeletonText width="55%" lineHeight={19} />
        </View>
        <SkeletonBlock
          width={120}
          height={controlSize.sm.minHeight}
          radius={borderRadius.button}
          style={styles.action}
        />
      </View>
    </Card>
  );
}

/**
 * The card itself, for a screen that already holds the day's puzzle: the
 * puzzle list draws the same card at its top, so home and the list show
 * the Daily Puzzle the same way. `testID` names the button.
 */
export function DailyPuzzleContent({
  puzzle,
  testID = "home-daily-puzzle",
}: {
  puzzle: PuzzleSummary;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const renderSquare = useFenSquares(puzzle.fen);

  return (
    <Card padding="none" style={styles.card}>
      <View style={styles.board}>
        <StaticBoard
          maxSize={BOARD_SIZE}
          showCoordinates={false}
          renderSquare={renderSquare}
        />
      </View>
      <View style={styles.body}>
        <View style={styles.text}>
          <Text style={[styles.eyebrow, { color: colors.mutedForeground }]}>
            {t("puzzle.daily")}
          </Text>
          <Text
            accessibilityRole="header"
            numberOfLines={2}
            style={[styles.title, { color: colors.foreground }]}
          >
            {puzzle.title}
          </Text>
          <Text style={[styles.side, { color: colors.mutedForeground }]}>
            {isBlackToMoveFromFen(puzzle.fen)
              ? t("puzzle.blackToMove")
              : t("puzzle.whiteToMove")}
          </Text>
        </View>
        <Button
          title={t("puzzle.detail.startSolving")}
          size="sm"
          style={styles.action}
          testID={testID}
          onPress={() =>
            router.push({
              pathname: "/practice/puzzle/[id]",
              params: { id: puzzle.id, title: puzzle.title },
            })
          }
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: "row",
    padding: spacing.md,
    gap: spacing.md,
  },
  board: {
    width: BOARD_SIZE,
  },
  body: {
    flex: 1,
    minWidth: 0,
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  text: {
    gap: spacing.xs,
  },
  eyebrow: {
    fontSize: fontSize.xs,
    fontWeight: fontWeight.bold,
  },
  title: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.bold,
  },
  side: {
    fontSize: fontSize.sm,
  },
  action: {
    alignSelf: "flex-end",
  },
});
