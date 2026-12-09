import { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { replayMoves } from "@blindfold-chess/features/chess-core";
import { computeRecallStats } from "@blindfold-chess/features/recall";
import { SIDES, type Side } from "@blindfold-chess/types";

import {
  BottomBar,
  ModeButtonRow,
  ResultSectionCaption,
  Screen,
} from "../../../../components";
import { accuracyStatLine } from "../../../../features/fen/components";
import {
  ChessBoard,
  MoveHistory,
} from "../../../../features/ai-game/components";
import { useChessBoardSize } from "../../../../features/ai-game/components/ChessBoard";
import { MoveNavigation } from "../../../../features/recall/components/MoveNavigation";
import { useAutoReplay } from "../../../../features/recall/hooks/useAutoReplay";
import { RecallMoveStrip } from "../../../../features/recall/components/RecallMoveStrip";
import { SegmentedBar } from "../../../../features/recall/components/SegmentedBar";
import { readRecallPgn } from "../../../../features/recall/lib/pgn";
import { decodeRecallLog } from "../../../../features/recall/lib/result-params";
import {
  plyOutcomes,
  positionOfEntry,
  type PlyOutcome,
} from "../../../../features/recall/recall-state";
import { useContentWidth } from "../../../../layout";
import { parseEnumParam } from "../../../../lib/route-params";
import { useCloseSession } from "../../../../navigation/use-close-session";
import { useReturnToGame } from "../../../../navigation/use-return-to-game";
import {
  fontSize,
  fontWeight,
  spacing,
  useTheme,
  withAlpha,
} from "../../../../theme";

/**
 * The recall summary (the web's `RecallSummary`, shown there under the
 * finished board), laid out as position memory's result: the recall rate
 * headed like its accuracy, over the same bar split first-try / stumbled /
 * couldn't-recall, the wrong-try count where it notes extra pieces, and the
 * exact figures in its small stat line (the web leads with a large centred
 * "Recall rate: x% (a/b)" instead). Then the game's board, headed as
 * position memory's boards are (the web's has no heading), with
 * the web's step buttons under it, "By Move" — one marker per move and per
 * wrong try — and the moves, headed as position memory's boards are, with
 * an icon for each list; each move is dotted in the bar's colour for how it
 * went. The recall is over, so the board is drawn with every piece, as the
 * web's finished board is revealed by default, and opens on the final
 * position; a marker or a move steps it to that point, where the web opens
 * its quick-peek. The play button between the step buttons replays the
 * game a move a second (`useAutoReplay`); stepping or tapping stops it.
 * The footer is the other result screens' `ModeButtonRow`:
 * "Play again" replays the same PGN from move 1, and the other button goes
 * back to where the recall was started (the setup's "Start with another
 * PGN", the saved game, or the AI game it was opened from, which is
 * underneath in the same stack). As in `PracticeResultScreen`'s `"game"`
 * exits, the way back to an AI game is the filled one; otherwise "Play
 * again" is.
 */
export default function RecallResult() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { close } = useCloseSession("/practice/recall");
  const params = useLocalSearchParams<{
    pgn: string;
    color: string;
    from: string;
    /** The run's final "Auto-fill opponent's moves", handed back on "Play again". */
    auto: string;
    log: string;
  }>();
  const backToGame = useReturnToGame({ from: params.from });
  const log = useMemo(() => decodeRecallLog(params.log), [params.log]);
  const stats = computeRecallStats(log);
  const game = useMemo(() => readRecallPgn(params.pgn ?? ""), [params.pgn]);
  const positions = useMemo(
    () => (game ? replayMoves(game.moves, game.startingFen) : []),
    [game],
  );
  const playerColor = parseEnumParam<Side>(params.color, SIDES, "white");
  const lastPly = Math.max(positions.length - 1, 0);
  const { ply, playing, goTo: setPly, togglePlay } = useAutoReplay(lastPly);
  const shown = positions[Math.min(ply, lastPly)];
  // The step buttons span the board's width, not the screen's. The board
  // is only looked at here, so it keeps the column's own margins rather
  // than reaching out to a played-on board's narrow ones.
  const width = useContentWidth();
  const boardSize = useChessBoardSize(width - spacing.lg * 2);
  const outcomes = useMemo(() => plyOutcomes(log), [log]);
  const outcomeColor: Record<PlyOutcome, string> = {
    nailed: colors.success,
    struggled: colors.warning,
    missed: colors.destructive,
    auto: withAlpha(colors.mutedForeground, 0.4),
  };
  // The wrong-try marker's colour in "By Move" (`RecallMoveStrip`).
  const wrongTryColor = withAlpha(colors.destructive, 0.7);

  const restart = () =>
    router.replace({
      pathname: "/practice/recall/session",
      params: {
        pgn: params.pgn,
        color: playerColor,
        from: params.from,
        auto: params.auto,
      },
    });

  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View>
          <ResultSectionCaption>
            {t("recall.summary.rateLabel")}
          </ResultSectionCaption>
          {stats.total === 0 ? (
            <Text style={[styles.completed, { color: colors.mutedForeground }]}>
              {t("recall.completed")}
            </Text>
          ) : (
            <>
              <SegmentedBar
                total={stats.total}
                segments={[
                  {
                    key: "nailed",
                    value: stats.nailed,
                    color: colors.success,
                    label: t("recall.summary.nailed"),
                  },
                  {
                    key: "struggled",
                    value: stats.struggled,
                    color: colors.warning,
                    label: t("recall.summary.struggled"),
                  },
                  {
                    key: "missed",
                    value: stats.missed,
                    color: colors.destructive,
                    label: t("recall.summary.missed"),
                  },
                ]}
              />
              {stats.mistakes > 0 && (
                <View style={styles.mistakesRow}>
                  <View
                    style={[
                      styles.mistakesSwatch,
                      { backgroundColor: wrongTryColor },
                    ]}
                  />
                  <Text
                    style={[styles.mistakes, { color: colors.mutedForeground }]}
                  >
                    {t("recall.summary.mistakes", { count: stats.mistakes })}
                  </Text>
                </View>
              )}
              <Text
                style={[styles.statLine, { color: colors.mutedForeground }]}
                testID="result-score"
              >
                {accuracyStatLine(
                  t("recall.summary.rateLabel"),
                  stats.recallRate * 100,
                  stats.recalled,
                  stats.total,
                )}
              </Text>
            </>
          )}
        </View>

        {shown && (
          <View>
            <ResultSectionCaption>
              {t("recall.summary.replayTitle")}
            </ResultSectionCaption>
            <View style={styles.board}>
              <ChessBoard
                fen={shown.fen}
                flipped={playerColor === "black"}
                lastMove={shown.lastMove ?? null}
                maxSize={boardSize}
              />
              <View style={{ width: boardSize }}>
                <MoveNavigation
                  ply={ply}
                  lastPly={lastPly}
                  onChange={setPly}
                  playback={{ playing, onToggle: togglePlay }}
                />
              </View>
            </View>
          </View>
        )}

        {log.length > 0 && (
          <View>
            <ResultSectionCaption
              icon="list"
              hint={t("recall.summary.reviewHint")}
            >
              {t("recall.summary.reviewTitle")}
            </ResultSectionCaption>
            <RecallMoveStrip
              log={log}
              onEntryPress={(index) => setPly(positionOfEntry(log, index))}
            />
          </View>
        )}

        {game && game.moves.length > 0 && (
          <View>
            <ResultSectionCaption icon="document-text-outline">
              {t("recall.moves")}
            </ResultSectionCaption>
            <MoveHistory
              moves={game.moves}
              startingFen={game.startingFen}
              selectedIndex={ply - 1}
              onMovePress={(index) => setPly(index + 1)}
              markColor={(index) => {
                const outcome = outcomes[index];
                return outcome && outcomeColor[outcome];
              }}
            />
          </View>
        )}
      </ScrollView>

      <BottomBar>
        {backToGame ? (
          <ModeButtonRow
            secondary={{
              title: t("recall.summary.restart"),
              icon: "refresh",
              onPress: restart,
              testID: "recall-restart",
            }}
            primary={{
              title: t("practiceResult.backToGame"),
              icon: "arrow-undo",
              onPress: backToGame,
              testID: "recall-back-to-game",
            }}
          />
        ) : (
          <ModeButtonRow
            secondary={
              params.from === "setup"
                ? {
                    title: t("recall.summary.startNew"),
                    icon: "document-text-outline",
                    onPress: close,
                    testID: "recall-start-new",
                  }
                : {
                    title: t("common.back"),
                    icon: "arrow-back",
                    onPress: close,
                    testID: "recall-back",
                  }
            }
            primary={{
              title: t("recall.summary.restart"),
              icon: "refresh",
              onPress: restart,
              testID: "recall-restart",
            }}
          />
        )}
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // `PracticeResultScreen`'s padding, with position memory's `gap-6`
  // between the parts.
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  completed: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
    textAlign: "center",
  },
  // Position memory's extra-pieces line: a swatch and a note under the
  // legend, for a count the bar has no segment for.
  mistakesRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    marginTop: spacing.sm + 4,
  },
  mistakesSwatch: {
    width: 12,
    height: 12,
    borderRadius: 4,
    flexShrink: 0,
  },
  mistakes: {
    flexShrink: 1,
    fontSize: fontSize.xs,
  },
  // Position memory's stat line under its bar.
  statLine: {
    marginTop: spacing.md,
    fontSize: fontSize.sm,
    textAlign: "center",
    fontVariant: ["tabular-nums"],
  },
  board: {
    alignItems: "center",
    gap: 12,
  },
});
