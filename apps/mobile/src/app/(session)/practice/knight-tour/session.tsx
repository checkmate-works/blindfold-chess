import { useCallback } from "react";
import { View, Text, StyleSheet, ScrollView, Alert } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter, useLocalSearchParams } from "expo-router";
import { isTourComplete } from "@blindfold-chess/features/knight-tour";
import { useKnightTour } from "@blindfold-chess/features/knight-tour/client";
import { isValidSquare } from "@blindfold-chess/features/common";

import {
  BottomBar,
  Button,
  ProgressBar,
  Screen,
  SessionPanes,
  SessionScreen,
} from "../../../../components";
import {
  BlindMoveInput,
  KnightTourBoard,
  MoveHistory,
} from "../../../../features/knight-tour/components";
import {
  useTheme,
  spacing,
  fontSize,
  fontWeight,
  monoFont,
  withAlpha,
} from "../../../../theme";

const TOTAL_SQUARES = 64;

/**
 * The tour, stacked from the top as the web's `KnightTourPlayingLayout`:
 * the progress bar, the current square, the board (or, blindfolded, the
 * piece-and-coordinate keypad), the move history. Undo and Quit, which the
 * web puts at the end of that stack, are pinned in the bottom bar so they
 * stay in reach however far the history has grown.
 *
 * With a board, the parts go to `SessionPanes`, which on a tablet on its
 * side draws the board in a pane of its own and the rest beside it. The
 * notice that the knight is stuck takes the board's place in either
 * arrangement, as it always did on a phone.
 *
 * The header's × leaves without a result, like every session's; Quit asks,
 * then shows the result of the tour so far, as the web's does.
 */
export default function KnightTourSession() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{
    startingSquare: string;
    blindfold: string;
  }>();

  // Same fallback as the web session page when the square is missing.
  const startingSquare =
    params.startingSquare && isValidSquare(params.startingSquare)
      ? params.startingSquare
      : "a1";
  const blindfold = params.blindfold === "1";

  const tour = useKnightTour({ initialStartingSquare: startingSquare });
  const { move, moveHistory, availableMoves } = tour;

  // The result screen rebuilds the tour from its visit order, so the path is
  // the only thing it needs.
  const finish = useCallback(
    (path: readonly string[]) => {
      router.replace({
        pathname: "/practice/knight-tour/result",
        params: { path: path.join(",") },
      });
    },
    [router],
  );

  const handleMove = useCallback(
    (square: string) => {
      const next = move(square);
      if (next && isTourComplete(next.visitedSquares)) {
        finish(next.moveHistory);
      }
    },
    [move, finish],
  );

  const handleQuit = () => {
    Alert.alert(
      t("knightTour.session.quitConfirmTitle"),
      t("knightTour.session.quitConfirmMessage"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          // Not destructive: ending shows the result so far and loses
          // nothing.
          text: t("knightTour.session.quitConfirmYes"),
          onPress: () => finish(moveHistory),
        },
      ],
    );
  };

  const visited = tour.visitedSquares.size;
  const isStuck = availableMoves.length === 0;

  // Each part pads itself to the column's margin: side by side they stand
  // in the controls pane, which pads nothing at its sides.
  const lead = (
    <View style={styles.lead}>
      <ProgressBar current={visited} total={TOTAL_SQUARES} />

      <View style={styles.position}>
        <Text style={[styles.positionLabel, { color: colors.mutedForeground }]}>
          {t("knightTour.session.currentPosition")}
        </Text>
        <Text
          style={[
            styles.positionValue,
            blindfold && styles.positionBlind,
            { color: colors.foreground },
          ]}
          testID="knight-tour-current"
        >
          {tour.currentSquare}
        </Text>
      </View>
    </View>
  );

  // What stands where the board does: the board, the keypad of a blindfold
  // tour, or the notice that the knight has no move left.
  const play = isStuck ? (
    <View
      style={[
        styles.stuck,
        {
          backgroundColor: withAlpha(colors.destructive, 0.1),
          borderColor: withAlpha(colors.destructive, 0.2),
        },
      ]}
    >
      <Text style={[styles.stuckTitle, { color: colors.destructive }]}>
        {t("knightTour.session.stuck")}
      </Text>
      <Text style={[styles.stuckHint, { color: colors.mutedForeground }]}>
        {t("knightTour.session.stuckHint")}
      </Text>
    </View>
  ) : blindfold ? (
    <View style={styles.padded}>
      <BlindMoveInput
        visitedSquares={tour.visitedSquares}
        availableMoves={availableMoves}
        onMove={handleMove}
      />
    </View>
  ) : (
    <KnightTourBoard
      currentSquare={tour.currentSquare}
      visitedSquares={tour.visitedSquares}
      tappableSquares={availableMoves}
      onSquarePress={handleMove}
    />
  );

  // `MoveHistory` draws nothing before the first move is in, and then
  // nothing is spaced apart from it either.
  const hasHistory = moveHistory.length > 0;
  const playStyle = hasHistory ? styles.beforeHistory : undefined;
  const history = hasHistory && (
    <View style={styles.padded}>
      <MoveHistory
        title={t("knightTour.session.moveHistory")}
        moves={moveHistory}
      />
    </View>
  );

  const footer = (
    <BottomBar style={styles.footer}>
      <Button
        title={t("knightTour.session.undo")}
        icon="arrow-undo"
        onPress={tour.undo}
        disabled={!tour.canUndo}
        variant="secondary"
        style={styles.footerButton}
        testID="knight-tour-undo"
      />
      <Button
        title={t("knightTour.session.quit")}
        onPress={handleQuit}
        style={[styles.footerButton, { backgroundColor: colors.destructive }]}
        textStyle={{ color: colors.destructiveForeground }}
        testID="knight-tour-quit"
      />
    </BottomBar>
  );

  // A blindfold tour has no board to give a pane to, so it is one column
  // in every window.
  if (blindfold) {
    return (
      <Screen edges={["left", "right"]}>
        <ScrollView contentContainerStyle={styles.content}>
          {lead}
          <View style={playStyle}>{play}</View>
          {history}
        </ScrollView>
        {footer}
      </Screen>
    );
  }

  return (
    <SessionScreen edges={["left", "right"]}>
      <SessionPanes
        scroll={{}}
        style={styles.content}
        lead={lead}
        board={play}
        boardStyle={playStyle}
        footer={footer}
      >
        {history}
      </SessionPanes>
    </SessionScreen>
  );
}

/**
 * The web's sizes: blocks `gap-6` apart; the current square in `text-3xl`
 * (`text-5xl` blindfolded, where it is the whole picture) bold mono under
 * its `text-sm` label; the stuck box's `rounded-md p-4` with `mt-1` between its lines;
 * Undo and Quit `gap-2` apart.
 */
const styles = StyleSheet.create({
  // No padding at the sides: the board's squares are what the player
  // taps, so it reaches past the margin the other parts keep, out to
  // `boardSideInset` (the board's own default), where the squares are 44pt
  // on a 375pt phone.
  content: {
    paddingVertical: spacing.lg,
  },
  lead: {
    paddingHorizontal: spacing.lg,
    gap: spacing.lg,
    marginBottom: spacing.lg,
  },
  padded: {
    paddingHorizontal: spacing.lg,
  },
  beforeHistory: {
    marginBottom: spacing.lg,
  },
  position: {
    alignItems: "center",
  },
  positionLabel: {
    fontSize: fontSize.sm,
    marginBottom: spacing.sm,
  },
  positionValue: {
    fontSize: 30,
    fontWeight: fontWeight.bold,
    fontFamily: monoFont,
  },
  positionBlind: {
    fontSize: 48,
  },
  stuck: {
    marginHorizontal: spacing.lg,
    padding: spacing.md,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: "center",
    gap: spacing.xs,
  },
  stuckTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
  },
  stuckHint: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
  footer: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  footerButton: {
    flex: 1,
  },
});
