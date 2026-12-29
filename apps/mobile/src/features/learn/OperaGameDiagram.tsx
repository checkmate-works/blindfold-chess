import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  getFenAfterMoves,
  getStartingFen,
} from "@blindfold-chess/features/chess-core";
import { OPERA_GAME_MOVES } from "@blindfold-chess/features/learn-diagrams/opera-game";
import { Button, StaticBoard } from "../../components";
import { useFenSquares } from "../../components/use-fen-squares";
import { useFontScale } from "../../layout";
import { useLiveRegion } from "../../lib/live-region";
import {
  borderRadius,
  fontSize,
  fontWeight,
  monoFont,
  spacing,
  useTheme,
  withAlpha,
} from "../../theme";
import { MoveNavigation } from "../recall/components/MoveNavigation";
import { useAutoReplay } from "../recall/hooks/useAutoReplay";
import { RECALL_SAMPLE_PARAM } from "../recall/settings";

const LAST_PLY = OPERA_GAME_MOVES.length;

/**
 * The score's move-number column at the default text size, grown by the
 * system font scale where it is drawn. A fixed 36pt held "17." only up to
 * about 1.1x, so larger text wrapped or cut the number; a `minWidth` would
 * let the two-digit rows grow past the one-digit ones and the moves would
 * no longer line up. Scaling the one width keeps every row on one edge.
 */
const MOVE_NUMBER_WIDTH = 36;

/** The score as numbered rows: White's move and Black's reply, by ply. */
const SCORE_ROWS = Array.from(
  { length: Math.ceil(LAST_PLY / 2) },
  (_, row) => ({
    number: row + 1,
    plies: [row * 2 + 1, row * 2 + 2].filter((ply) => ply <= LAST_PLY),
  }),
);

/**
 * The article's sample game, replayed on the board without a network
 * request. Under the board are the recall result's controls: to the start,
 * one move back, play / pause (a move a second, `useAutoReplay`), one move
 * on, to the end. The whole score opens under them on demand, each move a
 * tap away from its position, the one shown marked: a score that showed
 * only the move just played left the article's point, what a game written
 * out looks like, behind twenty-odd taps. Last, the same game is offered
 * to recall (the recall setup with the game filled in, as its sample).
 */
export function OperaGameDiagram() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const fontScale = useFontScale();
  const [scoreOpen, setScoreOpen] = useState(false);
  const { ply, playing, goTo, togglePlay } = useAutoReplay(LAST_PLY, 0);
  const positions = useMemo(() => {
    const result = [getStartingFen()];
    for (const move of OPERA_GAME_MOVES)
      result.push(getFenAfterMoves(result[result.length - 1], [move]));
    return result;
  }, []);
  const renderSquare = useFenSquares(positions[ply]);
  const caption =
    (ply > 0
      ? `${Math.ceil(ply / 2)}${ply % 2 ? "." : "..."} ${OPERA_GAME_MOVES[ply - 1]} · `
      : "") + `${ply} / ${LAST_PLY}`;
  const captionRegion = useLiveRegion(caption);

  return (
    <View style={[styles.panel, { borderColor: colors.panelBorder }]}>
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.foreground }]}
      >
        {t("learn.sampleGame")}
      </Text>
      <StaticBoard maxSize={420} renderSquare={renderSquare} />
      <Text
        {...captionRegion}
        style={[styles.caption, { color: colors.foreground }]}
      >
        {caption}
      </Text>
      <MoveNavigation
        ply={ply}
        lastPly={LAST_PLY}
        onChange={goTo}
        playback={{ playing, onToggle: togglePlay }}
      />

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: scoreOpen }}
        onPress={() => setScoreOpen((open) => !open)}
        style={styles.scoreToggle}
        testID="opera-game-score-toggle"
      >
        <Text style={[styles.scoreToggleText, { color: colors.linkPrimary }]}>
          {scoreOpen ? t("learn.hideScore") : t("learn.showScore")}
        </Text>
        <Ionicons
          name={scoreOpen ? "chevron-up" : "chevron-down"}
          size={16}
          color={colors.linkPrimary}
        />
      </Pressable>
      {scoreOpen && (
        <View style={styles.score} testID="opera-game-score">
          {SCORE_ROWS.map((row) => (
            <View key={row.number} style={styles.scoreRow}>
              <Text
                style={[
                  styles.moveNumber,
                  {
                    width: MOVE_NUMBER_WIDTH * Math.max(fontScale, 1),
                    color: colors.mutedForeground,
                  },
                ]}
              >
                {row.number}.
              </Text>
              {row.plies.map((movePly) => {
                const current = movePly === ply;
                return (
                  <Pressable
                    key={movePly}
                    accessibilityRole="button"
                    accessibilityState={{ selected: current }}
                    onPress={() => goTo(movePly)}
                    style={[
                      styles.move,
                      current && {
                        backgroundColor: withAlpha(colors.primary, 0.15),
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.moveText,
                        { color: colors.foreground },
                        current && styles.moveTextCurrent,
                      ]}
                    >
                      {OPERA_GAME_MOVES[movePly - 1]}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      )}

      <Button
        variant="outline"
        icon="repeat-outline"
        title={t("learn.recallThisGame")}
        testID="opera-game-recall"
        onPress={() =>
          router.push({
            pathname: "/practice/recall",
            params: { [RECALL_SAMPLE_PARAM]: "1" },
          })
        }
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    borderWidth: 1,
    borderRadius: 12,
    padding: spacing.sm,
    gap: spacing.md,
  },
  title: { fontSize: 17, fontWeight: "600" },
  caption: { textAlign: "center", fontSize: 15 },
  scoreToggle: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    minHeight: 44,
  },
  scoreToggleText: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  score: {
    gap: 2,
  },
  scoreRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  // Its width is set where it is drawn: MOVE_NUMBER_WIDTH, scaled.
  moveNumber: {
    fontFamily: monoFont,
    fontSize: fontSize.sm,
    textAlign: "right",
    paddingRight: spacing.sm,
  },
  move: {
    flex: 1,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.sm,
  },
  moveText: {
    fontFamily: monoFont,
    fontSize: fontSize.md,
  },
  moveTextCurrent: {
    fontWeight: fontWeight.bold,
  },
});
