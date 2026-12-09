import { useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Share,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { generatePgn } from "@blindfold-chess/features/chess-core";
import { winnerSide } from "@blindfold-chess/features/game-record";
import type { AlgebraicNotation } from "@blindfold-chess/types";

import {
  BottomBar,
  Button,
  Card,
  ListRow,
  ListSection,
  ModeButtonRow,
  Screen,
  SectionTitle,
} from "../../../components";
import { MoveHistory } from "../../../features/ai-game/components";
import { useChessBoardSize } from "../../../features/ai-game/components/ChessBoard";
import {
  deleteSavedGame,
  type SavedGame,
} from "../../../features/game-history/game-history";
import {
  AidMarkerLegend,
  OperationSummarySection,
  PositionCaption,
  aidMarkerColor,
} from "../../../features/game-history/OperationRecord";
import { PlaySettingsRecord } from "../../../features/game-history/PlaySettingsRecord";
import { ReviewBoard } from "../../../features/game-history/ReviewBoard";
import {
  aidMarkerOf,
  aidMarkersIn,
  operationLogsByMoveIndex,
  summarizeOperations,
} from "../../../features/game-history/review-operations";
import {
  lastPlyOf,
  moveIndexOfPly,
  plyOfMoveIndex,
  reviewPositions,
  reviewTerminationMark,
} from "../../../features/game-history/review-replay";
import { SideMark } from "../../../features/game-history/SideMark";
import { useSavedGames } from "../../../features/game-history/useSavedGames";
import { useAutoReplay } from "../../../features/recall/hooks/useAutoReplay";
import { useContentWidth } from "../../../layout";
import { HeaderIconButton } from "../../../navigation/HeaderIconButton";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { useTheme, borderRadius, fontSize, spacing } from "../../../theme";

/** PGN result token for the player's result and colour. */
function resultToken(game: SavedGame): string {
  // PGN's token for a game still being played.
  if (game.result === undefined) return "*";
  const winner = winnerSide(game.result, game.playerColor);
  if (winner === null) return "1/2-1/2";
  return winner === "white" ? "1-0" : "0-1";
}

/**
 * The game as PGN with real headers: chess.js fills the seven required tags
 * with "?" placeholders, so those are replaced with the date, the players
 * and the result; `SetUp` / `FEN` from a custom start are kept.
 */
function pgnOf(game: SavedGame, you: string, engine: string): string {
  const generated = generatePgn(game.moves, game.startingFen);
  if (!generated.ok) return game.moves.join(" ");
  const lines = generated.value.split("\n");
  const kept = lines.filter((l) => /^\[(SetUp|FEN) /.test(l));
  const movetext = lines
    .filter((l) => !l.startsWith("["))
    .join(" ")
    .trim()
    .replace(/\s*\*$/, "");
  const result = resultToken(game);
  const date = game.finishedAt.slice(0, 10).replace(/-/g, ".");
  const [white, black] =
    game.playerColor === "white" ? [you, engine] : [engine, you];
  return [
    `[Date "${date}"]`,
    `[White "${white}"]`,
    `[Black "${black}"]`,
    `[Result "${result}"]`,
    ...kept,
    "",
    `${movetext} ${result}`,
  ].join("\n");
}

/**
 * One saved game, reviewed: its board stepped through from the start to the
 * end with every piece shown, the moves (a tap shows that position), the
 * game's facts, how it was played (the aid and mistakes the device
 * recorded, the display settings it started under and their changes), and
 * the ways to use it — resume a game in progress, replay it from memory in
 * recall, share the PGN, or delete it.
 *
 * The board comes first and the moves straight under it, so a move tapped
 * in the list and the board it moves stay close together; a move that took
 * aid carries a coloured dot, and the line under the board breaks down the
 * move shown. Resume (or recall, for a finished game) is pinned under the
 * page, since the review pushes everything after the board below the fold;
 * the rarer Share and Delete end the page.
 */
export default function SavedGameScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { games } = useSavedGames();
  const game = games?.find((g) => g.id === id);

  if (!game) {
    return <Screen edges={["bottom"]}>{null}</Screen>;
  }
  return <SavedGameReview game={game} />;
}

function SavedGameReview({ game }: { game: SavedGame }) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const width = useContentWidth();
  // The board is only looked at here, so it keeps the column's margins
  // rather than reaching out to a played-on board's narrow ones.
  const boardSize = useChessBoardSize(width - spacing.md * 2);

  const { moves, startingFen } = game;
  const positions = useMemo(
    () => reviewPositions({ moves, startingFen }),
    [moves, startingFen],
  );
  const lastPly = lastPlyOf(positions);
  // Opens on the final position: how the game ended, or where it was left.
  const { ply, playing, goTo, togglePlay } = useAutoReplay(lastPly);
  const [flipped, setFlipped] = useState(game.playerColor === "black");
  // The flip is in the header, where the AI game, the recall and the puzzle
  // have theirs; it also stays in reach there once the board has scrolled
  // away under the moves.
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <HeaderIconButton
          icon="swap-vertical"
          accessibilityLabel={t("gameHistory.review.flipBoard")}
          onPress={() => setFlipped((f) => !f)}
          testID="game-review-flip"
        />
      ),
    });
  }, [navigation, t]);
  const [pgnShown, setPgnShown] = useState(false);
  const inProgress = game.result === undefined;
  const scrollRef = useRef<ScrollViewInstance>(null);

  const logsByMoveIndex = useMemo(
    () =>
      operationLogsByMoveIndex({
        moves,
        startingFen,
        playerColor: game.playerColor,
        operationLogs: game.operationLogs,
      }),
    [moves, startingFen, game.playerColor, game.operationLogs],
  );
  const markers = aidMarkersIn(logsByMoveIndex.values());
  const summary = summarizeOperations(game);
  const shownMoveIndex = moveIndexOfPly(ply);

  // A change in the settings record is far below the board: showing its
  // position brings the board back into view.
  const showPly = (target: number) => {
    goTo(target);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };

  const pgn = pgnOf(
    game,
    t("gameHistory.you"),
    t("gameHistory.engine", { level: game.skillLevel }),
  );

  const handleDelete = () => {
    // No confirmation: the notice the list shows carries Undo, which is
    // the cheaper safeguard for a deletion that can be taken back (HIG:
    // no alert for a common, undoable action). Deleted: the list it goes
    // back to says so. Not deleted: this page stays and says so, rather
    // than nothing happening.
    void deleteSavedGame(game.id).then(
      () => {
        router.back();
        postScreenNotice({ kind: "gameDeleted", game });
      },
      () => postScreenNotice({ kind: "gameDeleteFailed" }),
    );
  };

  const resume = () =>
    router.push({
      pathname: "/play/ai-game/session",
      params: { resume: game.id },
    });
  const recall = () =>
    router.push({
      pathname: "/practice/recall/session",
      params: { pgn, color: game.playerColor },
    });

  return (
    <Screen edges={[]}>
      <View style={styles.body}>
        <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
          <ReviewBoard
            position={positions[ply] ?? positions[0]}
            playerColor={game.playerColor}
            ply={ply}
            lastPly={lastPly}
            onPlyChange={goTo}
            playback={{ playing, onToggle: togglePlay }}
            flipped={flipped}
            terminationMark={reviewTerminationMark(game, positions, ply)}
            size={boardSize}
            caption={
              moves.length > 0 ? (
                <PositionCaption
                  ply={ply}
                  san={moves[shownMoveIndex]}
                  startingFen={startingFen}
                  log={logsByMoveIndex.get(shownMoveIndex)}
                />
              ) : undefined
            }
          />

          {moves.length > 0 && (
            <View>
              <SectionTitle style={styles.sectionTitle}>
                {t("gameHistory.review.movesTitle")}
              </SectionTitle>
              <Card padding="none" style={styles.movesPanel}>
                <MoveHistory
                  moves={moves as AlgebraicNotation[]}
                  startingFen={startingFen}
                  selectedIndex={shownMoveIndex}
                  onMovePress={(index) => goTo(plyOfMoveIndex(index))}
                  markColor={
                    // A list with nothing to mark keeps its moves flush,
                    // without the dots' empty column.
                    markers.length > 0
                      ? (index) => {
                          const marker = aidMarkerOf(
                            logsByMoveIndex.get(index),
                          );
                          return marker
                            ? aidMarkerColor(colors, marker)
                            : undefined;
                        }
                      : undefined
                  }
                />
              </Card>
              <AidMarkerLegend markers={markers} />
            </View>
          )}

          <ListSection title={t("gameHistory.review.gameTitle")}>
            <ListRow
              title={t("gameHistory.resultLabel")}
              value={
                game.result
                  ? t(`gameHistory.result.${game.result}`)
                  : t("gameHistory.inProgress")
              }
            />
            <ListRow
              title={t("gameHistory.sideLabel")}
              trailing={<SideMark side={game.playerColor} />}
              accessibilityLabel={`${t("gameHistory.sideLabel")}: ${t(`gameHistory.side.${game.playerColor}`)}`}
            />
            <ListRow
              title={t("gameHistory.levelLabel")}
              value={String(game.skillLevel)}
            />
            <ListRow
              title={t("gameHistory.dateLabel")}
              value={new Date(game.finishedAt).toLocaleString(i18n.language)}
            />
          </ListSection>

          <OperationSummarySection
            summary={summary}
            hasLifetimeTotals={game.operationTotals !== undefined}
          />

          <PlaySettingsRecord
            playSettings={game.playSettings}
            playSettingsLog={game.playSettingsLog}
            startingFen={startingFen}
            onShowPly={showPly}
          />

          <View style={styles.pgnSection}>
            <ListSection>
              <ListRow
                title={t("gameHistory.review.pgnLabel")}
                accessory="none"
                trailing={
                  <Ionicons
                    name={pgnShown ? "chevron-up" : "chevron-down"}
                    size={18}
                    color={colors.mutedForeground}
                  />
                }
                onPress={() => setPgnShown((shown) => !shown)}
                accessibilityLabel={
                  pgnShown
                    ? t("gameHistory.review.hidePgn")
                    : t("gameHistory.review.showPgn")
                }
                testID="game-review-pgn-toggle"
              />
            </ListSection>
            {pgnShown && (
              <View
                style={[
                  styles.pgnBox,
                  {
                    backgroundColor: colors.card,
                    borderColor: colors.panelBorder,
                  },
                ]}
              >
                <Text
                  selectable
                  style={[styles.pgn, { color: colors.foreground }]}
                >
                  {pgn}
                </Text>
              </View>
            )}
          </View>

          <View style={styles.secondaryActions}>
            <Button
              title={t("gameHistory.share")}
              variant="outline"
              fullWidth
              onPress={() => void Share.share({ message: pgn })}
            />
            <Button
              title={t("gameHistory.delete")}
              variant="ghost"
              fullWidth
              onPress={handleDelete}
              textStyle={{ color: colors.destructive }}
            />
          </View>
        </ScrollView>
        <ScreenNoticeSnackbar />
      </View>

      <BottomBar>
        {inProgress ? (
          <ModeButtonRow
            secondary={{ title: t("gameHistory.recall"), onPress: recall }}
            primary={{
              title: t("gameHistory.resume"),
              icon: "play",
              onPress: resume,
            }}
          />
        ) : (
          <Button
            title={t("gameHistory.recall")}
            size="lg"
            fullWidth
            onPress={recall}
          />
        )}
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    gap: spacing.xl,
  },
  // `ListSection`'s own gap between its heading and its panel.
  sectionTitle: {
    marginBottom: 12,
  },
  movesPanel: {
    paddingHorizontal: spacing.md,
  },
  pgnSection: {
    gap: spacing.sm,
  },
  pgnBox: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
  },
  pgn: {
    fontSize: fontSize.sm,
    lineHeight: 22,
  },
  secondaryActions: {
    gap: spacing.md,
  },
});
