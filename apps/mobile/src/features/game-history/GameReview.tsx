import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useNavigation } from "expo-router";
import { useTranslation } from "react-i18next";
import type { AlgebraicNotation } from "@blindfold-chess/types";

import {
  BottomBar,
  Card,
  ListRow,
  ListSection,
  Screen,
  SectionTitle,
} from "../../components";
import { MoveHistory } from "../ai-game/components";
import type { MoveMark } from "../ai-game/components/MoveHistory";
import { useChessBoardSize } from "../ai-game/components/ChessBoard";
import {
  AidMarkerLegend,
  OperationSummarySection,
  PositionCaption,
  aidMarkerColor,
  commentMoveMark,
  type ReviewPlayer,
} from "./OperationRecord";
import { PlaySettingsRecord } from "./PlaySettingsRecord";
import { ReviewBoard } from "./ReviewBoard";
import {
  aidMarkerOf,
  aidMarkersIn,
  operationLogsByMoveIndex,
  summarizeOperations,
} from "./review-operations";
import {
  lastPlyOf,
  moveIndexOfPly,
  plyOfMoveIndex,
  reviewPositions,
  reviewTerminationMark,
} from "./review-replay";
import type { ReviewedGame } from "./reviewed-game";
import { SideMark } from "./SideMark";
import { useAutoReplay } from "../recall/hooks/useAutoReplay";
import { useContentWidth } from "../../layout";
import { HeaderIconButton } from "../../navigation/HeaderIconButton";
import { useTheme, borderRadius, fontSize, spacing } from "../../theme";

export type GameReviewProps = {
  game: ReviewedGame;
  /**
   * The game as PGN, shown under its toggle. The screen builds it
   * (`reviewedGamePgn`): the players' names are the screen's, and its own
   * actions (share, recall) use the same text.
   */
  pgn: string;
  /**
   * Rows the screen adds to the game's facts, between the side and the
   * date: what it says about the opponent (the engine's level, its Elo).
   * One `ListRow`, or an array of them: `ListSection` draws its separators
   * between its direct children, so rows wrapped in a fragment would run
   * together.
   */
  facts?: ReactNode;
  /** The screen's rarer actions, which end the page (share, delete). */
  actions?: ReactNode;
  /**
   * The screen's main action, pinned under the page in a `BottomBar`
   * (resume, recall). Without one the page runs to the bottom edge.
   */
  footer?: ReactNode;
  /**
   * Drawn last over the scrolling page, above the bottom bar: the screen's
   * snackbar (`ScreenNoticeSnackbar`).
   */
  notice?: ReactNode;
  /**
   * Whose game it is: `self` (the default) for the viewer's own, `other` for
   * another member's published game. The rows that name the player
   * ("You played", "Your moves", "How you played") say "you" only for the
   * viewer's own game, and speak of the player otherwise.
   */
  player?: ReviewPlayer;
  /**
   * The position the review opens on, as a ply (0 the start, n after the
   * n-th move); the final position when absent. A link to one move's
   * comments opens there.
   */
  initialPly?: number;
  /**
   * Drawn right under the board, with the position shown: what the screen
   * has to say about that position (a published game's comments on it), so
   * the board and what is said about it stay together.
   */
  belowBoard?: (view: ReviewView) => ReactNode;
  /**
   * Drawn under the moves: what the screen lists across the whole game (a
   * published game's comments grouped by move), whose entries move the
   * board with `view.showPly`.
   */
  belowMoves?: (view: ReviewView) => ReactNode;
  /**
   * The moves, by index into `moves`, that carry a comment mark in the list
   * (`commentMoveMark`, a glyph after the move, apart from the aid dots
   * before it), explained in the legend under it.
   */
  commentedMoveIndexes?: ReadonlySet<number>;
};

/** The review's position, handed to the screen's slots. */
export type ReviewView = {
  /** The ply on the board: 0 for the start, n after the n-th move. */
  readonly ply: number;
  /**
   * Shows `ply` on the board and scrolls the page back up to the board, as
   * a change in the settings record does: the slot that calls it is below
   * the board, often far below.
   */
  readonly showPly: (ply: number) => void;
  /**
   * Scrolls the page by as little as brings `view` (drawn inside a slot)
   * wholly into sight, a margin clear of the edges, or its top to the top
   * when it is taller than the screen: a link to one comment opens the page
   * on it, and the least scroll keeps as much of the board above it in
   * sight as the screen allows. Does nothing for `null` or a view that
   * cannot be measured against the page.
   */
  readonly scrollIntoView: (view: ViewInstance | null) => void;
};

/** What `scrollIntoView` leaves between the view and the screen's edge. */
const SCROLL_INTO_VIEW_MARGIN = spacing.md;

/**
 * One game, reviewed: its board stepped through from the start to the end
 * with every piece shown, the moves (a tap shows that position), the game's
 * facts, how it was played (the aid and mistakes recorded, the display
 * settings it started under and their changes) and its PGN, followed by
 * whatever the screen does with the game.
 *
 * Both a game saved on the device (`app/play/games/[id].tsx`) and a game a
 * member published are reviewed here, from the one `ReviewedGame` shape
 * either converts to. They hold the same records (per-move operation logs,
 * the start-of-game display settings and their change log), and the board,
 * the move list and the record sections are already built out for them:
 * two screens drawing them apart would let a fix reach only one. What each
 * screen does with the game (resume, recall, share, delete, publish, its
 * words for the opponent) comes in through `facts`, `actions` and `footer`;
 * a published game's comments through `belowBoard`, `belowMoves` and
 * `commentedMoveIndexes`, and whose game it is through `player`. Every one
 * of them is optional, so the device's own game screen sets none.
 *
 * The board comes first and the moves straight under it, so a move tapped
 * in the list and the board it moves stay close together; a move that took
 * aid carries a coloured dot, and the line under the board breaks down the
 * move shown. The footer's action is pinned under the page, since the
 * review pushes everything after the board below the fold; the rarer
 * actions end the page. The board's flip is the header's, set here.
 */
export function GameReview({
  game,
  pgn,
  facts,
  actions,
  footer,
  notice,
  player = "self",
  initialPly,
  belowBoard,
  belowMoves,
  commentedMoveIndexes,
}: GameReviewProps) {
  const { t, i18n } = useTranslation();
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
  // Opens on the final position: how the game ended, or where it was left;
  // or on the position the screen was asked to show.
  const { ply, playing, goTo, togglePlay } = useAutoReplay(
    lastPly,
    initialPly === undefined
      ? lastPly
      : Math.max(0, Math.min(initialPly, lastPly)),
  );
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
  const scrollRef = useRef<ScrollViewInstance>(null);
  // The scrolling page's own height, which `scrollIntoView` scrolls within.
  const viewportHeight = useRef(0);

  const logsByMoveIndex = useMemo(
    () =>
      operationLogsByMoveIndex({
        moves,
        startingFen,
        setupPlies: game.setupPlies,
        playerColor: game.playerColor,
        operationLogs: game.operationLogs,
      }),
    [moves, startingFen, game.setupPlies, game.playerColor, game.operationLogs],
  );
  const markers = aidMarkersIn(logsByMoveIndex.values());
  const summary = summarizeOperations(game);
  const sideLabel =
    player === "self"
      ? t("gameHistory.sideLabel")
      : t("sharedGames.detail.sideLabel");
  const shownMoveIndex = moveIndexOfPly(ply);

  // A change in the settings record is far below the board: showing its
  // position brings the board back into view.
  const showPly = (target: number) => {
    goTo(target);
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };
  const scrollIntoView = (target: ViewInstance | null) => {
    const scrollView = scrollRef.current;
    const content = scrollView?.getInnerViewRef();
    if (!target || !scrollView || !content) return;
    target.measureLayout(content, (_x, top, _width, height) => {
      const fromTop = top - SCROLL_INTO_VIEW_MARGIN;
      const fromBottom =
        top + height + SCROLL_INTO_VIEW_MARGIN - viewportHeight.current;
      scrollView.scrollTo({
        y: Math.max(0, Math.min(fromTop, fromBottom)),
        animated: true,
      });
    });
  };
  const view: ReviewView = { ply, showPly, scrollIntoView };
  const hasComments =
    commentedMoveIndexes !== undefined && commentedMoveIndexes.size > 0;
  const commentMark: MoveMark | undefined = hasComments
    ? commentMoveMark(colors, t)
    : undefined;

  return (
    <Screen edges={footer ? [] : ["bottom"]}>
      <View style={styles.body}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          onLayout={(event) => {
            viewportHeight.current = event.nativeEvent.layout.height;
          }}
        >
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

          {belowBoard?.(view)}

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
                  moveMark={
                    commentMark
                      ? (index) =>
                          commentedMoveIndexes?.has(index)
                            ? commentMark
                            : undefined
                      : undefined
                  }
                />
              </Card>
              <AidMarkerLegend markers={markers} comments={hasComments} />
            </View>
          )}

          {belowMoves?.(view)}

          <ListSection title={t("gameHistory.review.gameTitle")}>
            <ListRow
              title={t("gameHistory.resultLabel")}
              value={
                game.result
                  ? // gameHistory.result.{win,loss,draw}
                    t(`gameHistory.result.${game.result}`)
                  : t("gameHistory.inProgress")
              }
            />
            <ListRow
              title={sideLabel}
              trailing={<SideMark side={game.playerColor} />}
              // gameHistory.side.{white,black}
              accessibilityLabel={`${sideLabel}: ${t(`gameHistory.side.${game.playerColor}`)}`}
            />
            {facts}
            <ListRow
              title={t("gameHistory.dateLabel")}
              value={new Date(game.playedAt).toLocaleString(i18n.language)}
            />
          </ListSection>

          <OperationSummarySection
            player={player}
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

          {actions ? (
            <View style={styles.secondaryActions}>{actions}</View>
          ) : null}
        </ScrollView>
        {notice}
      </View>

      {footer ? <BottomBar>{footer}</BottomBar> : null}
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
