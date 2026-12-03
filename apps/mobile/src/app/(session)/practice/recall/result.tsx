import { useMemo } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { replayMoves } from "@blindfold-chess/features/chess-core";
import { computeRecallStats } from "@blindfold-chess/features/recall";
import { SIDES, type Side } from "@blindfold-chess/types";

import { BottomBar, ModeButtonRow, Screen } from "../../../../components";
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
 * finished board): the recall rate with the first-try / stumbled /
 * couldn't-recall bar and the wrong-try count, then the game's board with
 * the web's step buttons under it, "By Move" — one marker per move and per
 * wrong try — and the moves, each dotted in the bar's colour for how it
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
  const { width } = useWindowDimensions();
  const boardSize = useChessBoardSize(width - spacing.lg * 2);
  const outcomes = useMemo(() => plyOutcomes(log), [log]);
  const outcomeColor: Record<PlyOutcome, string> = {
    nailed: colors.success,
    struggled: colors.warning,
    missed: colors.destructive,
    auto: withAlpha(colors.mutedForeground, 0.4),
  };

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
        {stats.total === 0 ? (
          <Text style={[styles.rate, { color: colors.foreground }]}>
            {t("recall.completed")}
          </Text>
        ) : (
          <View style={styles.report}>
            <Text style={[styles.rate, { color: colors.foreground }]}>
              {t("recall.summary.rateLabel")}:{" "}
              {(stats.recallRate * 100).toFixed(1)}% ({stats.recalled}/
              {stats.total})
            </Text>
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
              <Text
                style={[styles.mistakes, { color: colors.mutedForeground }]}
              >
                {t("recall.summary.mistakes", { count: stats.mistakes })}
              </Text>
            )}
          </View>
        )}

        {shown && (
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
        )}

        {log.length > 0 && (
          <View style={styles.review}>
            <View style={styles.reviewHeader}>
              <View style={styles.reviewTitleRow}>
                <Ionicons
                  name="list"
                  size={16}
                  color={colors.mutedForeground}
                />
                <Text
                  style={[styles.reviewTitle, { color: colors.foreground }]}
                >
                  {t("recall.summary.reviewTitle")}
                </Text>
              </View>
              <Text
                style={[styles.reviewHint, { color: colors.mutedForeground }]}
              >
                {t("recall.summary.reviewHint")}
              </Text>
            </View>
            <RecallMoveStrip
              log={log}
              onEntryPress={(index) => setPly(positionOfEntry(log, index))}
            />
          </View>
        )}

        {game && game.moves.length > 0 && (
          <View style={styles.review}>
            <View style={styles.reviewTitleRow}>
              <Ionicons
                name="document-text-outline"
                size={16}
                color={colors.mutedForeground}
              />
              <Text style={[styles.reviewTitle, { color: colors.foreground }]}>
                {t("recall.moves")}
              </Text>
            </View>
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
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  report: {
    alignItems: "center",
    gap: 12,
  },
  // The recall rate over the bar: `text-xl font-bold`, centred.
  rate: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    textAlign: "center",
  },
  mistakes: {
    fontSize: fontSize.xs,
  },
  board: {
    alignItems: "center",
    gap: 12,
  },
  review: {
    gap: spacing.sm,
  },
  reviewHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  reviewTitleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  reviewTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  reviewHint: {
    fontSize: fontSize.xs,
    flexShrink: 1,
    textAlign: "right",
  },
});
