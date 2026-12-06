import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type LayoutChangeEvent,
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import {
  getLastMoveDetails,
  isBlackToMoveFromFen,
  replayMoves,
} from "@blindfold-chess/features/chess-core";
import {
  BOARD_VISIBILITY_VALUES,
  type BoardVisibility,
  type GamePreferences,
} from "@blindfold-chess/features/game-preferences";
import {
  AUTO_FILL_ALL_THRESHOLD,
  DONT_KNOW_PROMPT_THRESHOLD,
  countCurrentMoveMistakes,
} from "@blindfold-chess/features/recall";
import {
  SIDES,
  type AlgebraicNotation,
  type Side,
} from "@blindfold-chess/types";

import {
  BottomBar,
  BottomSheet,
  Button,
  ListSection,
  ProgressBar,
  Screen,
  SelectRow,
  SwitchRow,
  WarningMark,
} from "../../../../components";
import {
  ButtonInput,
  ChessBoard,
  HideBoardBadge,
  InlineBoard,
  MoveHistory,
} from "../../../../features/ai-game/components";
import { useChessBoardSize } from "../../../../features/ai-game/components/ChessBoard";
import { recallFeedbackTitle } from "../../../../features/recall/lib/feedback";
import { readRecallPgn } from "../../../../features/recall/lib/pgn";
import { encodeRecallLog } from "../../../../features/recall/lib/result-params";
import {
  autoFillAll,
  createRecallState,
  isRecallComplete,
  revealRecallMove,
  setAutoOpponent,
  submitRecallMove,
  type RecallState,
} from "../../../../features/recall/recall-state";
import { useRecallSettings } from "../../../../features/recall/settings";
import {
  fitBoard,
  type MeasuredHeights,
} from "../../../../features/recall/lib/fit-board";
import { answerHaptics } from "../../../../lib/haptics";
import {
  GamePreferencesOverride,
  useGamePreferences,
} from "../../../../lib/game-preferences";
import { parseEnumParam } from "../../../../lib/route-params";
import { HeaderIconButton } from "../../../../navigation/HeaderIconButton";
import { useReturnToGame } from "../../../../navigation/use-return-to-game";
import { useCloseSession } from "../../../../navigation/use-close-session";
import {
  boardBleed,
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../../theme";

type Params = {
  pgn: string;
  color: string;
  /**
   * "setup" when opened from the recall setup screen, `FROM_GAME` when
   * opened from an AI game's moves sheet (the × and the summary then lead
   * back to the game).
   */
  from?: string;
  /**
   * "1" or "0" starts with "Auto-fill opponent's moves" on or off whatever
   * the saved setting says; absent, the saved setting applies. A recall
   * opened from a game (the AI game's moves sheet, a saved game) passes
   * "1", as the web's game recall link does (`autoOpponent=true`): the
   * player is going over their own side of a game they just played, so the
   * engine's replies fill in by themselves. The setup passes nothing, so a
   * pasted PGN starts where the player last left the switch. "Play again"
   * passes the state the run ended in, so a switch flipped during the run
   * carries over to the next one.
   */
  auto?: string;
};

/**
 * Recall (the web's `/practice/recall/session`), laid out as an AI game so
 * the two read as one screen: the progress, the covered board, one line for
 * the latest move's result and the SAN keypad (an opened board grows over
 * the result line until a key is pressed, `ExpandedBoard`),
 * and an uncovered board is played on, a move made there being graded like
 * one typed on the keypad,
 * with "I don't know" (and, from the second, "Auto-fill All") pinned in
 * the footer under them. The moves entered so far are off the screen,
 * behind the list icon in the header, as an AI game's are: a list always
 * in view is the game written out.
 *
 * Everything fits one screen without scrolling: "I don't know" is pressed
 * whenever the player is stuck, so it stays under the thumb rather than
 * below the fold, and the board gives up the height the footer takes on a
 * short phone (`fitBoard`). On a phone too short even for that (an
 * iPhone SE), the footer's buttons move to the end of the scrolling
 * content instead, so that the keypad's submit row is what stays in view.
 * "Auto-fill opponent's moves" is a setting, not something pressed every
 * move, so it moved off the screen into the gear's sheet; the chip beside
 * the progress keeps its state in view and opens the same sheet. It is
 * remembered on the device (`useRecallSettings`), so the next recall from
 * the setup starts where the player left it; a recall from a game starts
 * with it on (`Params.auto`).
 *
 * How the board is shown is the same sheet's other row and recall's own
 * setting (`RecallSettings.boardVisibility`), laid over the player's game
 * preferences so that `InlineBoard` reads it as it does in a game: always
 * open, covered until tapped (the default: the player looks when they
 * choose to), or no board at all.
 *
 * A wrong move is logged and can be tried again; after three on one move
 * "I don't know" turns into the primary "Show answer". The finished run
 * goes to the summary with the whole move log.
 */
export default function RecallSession() {
  const params = useLocalSearchParams<Params>();
  const game = useMemo(() => readRecallPgn(params.pgn ?? ""), [params.pgn]);
  const { close } = useCloseSession("/practice/recall");
  const { settings, isLoaded, updateSettings } = useRecallSettings();
  const { updatePreferences } = useGamePreferences();
  useReturnToGame({ from: params.from, confirm: true });
  const boardOverride = useMemo<Partial<GamePreferences>>(
    () => ({ boardVisibility: settings.boardVisibility }),
    [settings.boardVisibility],
  );

  useEffect(() => {
    if (!game) close();
  }, [game, close]);

  if (!game || !isLoaded) return <Screen>{null}</Screen>;
  return (
    <GamePreferencesOverride
      overrides={boardOverride}
      onUpdate={updatePreferences}
    >
      <RecallRun
        params={params}
        moves={game.moves}
        startingFen={game.hasFen ? game.startingFen : undefined}
        fullStartingFen={game.startingFen}
        firstMover={game.firstMover}
        startMoveNumber={game.startMoveNumber}
        initialAutoOpponent={
          params.auto === "1"
            ? true
            : params.auto === "0"
              ? false
              : settings.autoOpponent
        }
        onAutoOpponentChange={(autoOpponent) =>
          updateSettings({ autoOpponent })
        }
        boardVisibility={settings.boardVisibility}
        onBoardVisibilityChange={(boardVisibility) =>
          updateSettings({ boardVisibility })
        }
      />
    </GamePreferencesOverride>
  );
}

function RecallRun({
  params,
  moves,
  startingFen,
  fullStartingFen,
  firstMover,
  startMoveNumber,
  initialAutoOpponent,
  onAutoOpponentChange,
  boardVisibility,
  onBoardVisibilityChange,
}: {
  params: Params;
  moves: AlgebraicNotation[];
  startingFen: string | undefined;
  fullStartingFen: string;
  firstMover: Side;
  startMoveNumber: number;
  initialAutoOpponent: boolean;
  onAutoOpponentChange: (on: boolean) => void;
  boardVisibility: BoardVisibility;
  onBoardVisibilityChange: (visibility: BoardVisibility) => void;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const { colors, feedbackColors } = useTheme();
  const playerColor = parseEnumParam<Side>(params.color, SIDES, "white");
  const positions = useMemo(
    () => replayMoves(moves, fullStartingFen),
    [moves, fullStartingFen],
  );

  const [state, setState] = useState(() =>
    createRecallState({
      moves,
      firstMover,
      startMoveNumber,
      playerColor,
      autoOpponent: initialAutoOpponent,
    }),
  );
  const [revealed, setRevealed] = useState(false);
  // An opened board is drawn larger, down to the keypad, until the player
  // starts typing or taps it (`ExpandedBoard`).
  const [expanded, setExpanded] = useState(false);
  // A piece is held on the board: the column stops scrolling under it.
  const [pieceHeld, setPieceHeld] = useState(false);
  const [boardTop, setBoardTop] = useState<number | null>(null);
  const [keypadTop, setKeypadTop] = useState<number | null>(null);
  const [flipped, setFlipped] = useState(playerColor === "black");
  const [movesOpen, setMovesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [heights, setHeights] = useState<MeasuredHeights>({});
  const measure = (part: keyof MeasuredHeights) => (e: LayoutChangeEvent) => {
    const height = e.nativeEvent.layout.height;
    setHeights((h) => (h[part] === height ? h : { ...h, [part]: height }));
  };
  const insets = useSafeAreaInsets();
  const unpinnedPaddingBottom = Math.max(insets.bottom, CONTENT_PADDING_BOTTOM);
  const { boardMaxSize, pinFooter } = fitBoard(
    heights,
    FIXED_HEIGHT,
    unpinnedPaddingBottom - CONTENT_PADDING_BOTTOM,
  );
  const { fontScale } = useWindowDimensions();

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => (
        <View style={styles.headerButtons}>
          <HeaderIconButton
            icon="list"
            accessibilityLabel={t("recall.moves")}
            onPress={() => setMovesOpen(true)}
            testID="recall-moves"
          />
          {boardVisibility !== "never" && (
            <HeaderIconButton
              icon="swap-vertical"
              accessibilityLabel={t("aiGame.session.flipBoard")}
              onPress={() => setFlipped((current) => !current)}
            />
          )}
          <HeaderIconButton
            icon="settings-outline"
            accessibilityLabel={t("common.settings")}
            onPress={() => setSettingsOpen(true)}
            testID="recall-settings"
          />
        </View>
      ),
    });
  }, [navigation, t, boardVisibility]);

  const complete = isRecallComplete(state);
  const handedOff = useRef(false);
  // The result line's opacity, dipped by `blinkFeedback` on a wrong move.
  const feedbackOpacity = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!complete || handedOff.current) return;
    handedOff.current = true;
    router.replace({
      pathname: "/practice/recall/result",
      params: {
        pgn: params.pgn,
        color: playerColor,
        from: params.from ?? "",
        auto: state.autoOpponent ? "1" : "0",
        log: encodeRecallLog(state.log),
      },
    });
  }, [complete, state.log, state.autoOpponent, router, params, playerColor]);

  if (complete) return <Screen edges={[]}>{null}</Screen>;

  const position = positions[state.index] ?? positions[positions.length - 1];
  const played = moves.slice(0, state.index);
  // The move asked for is the side to move's, which is the opponent's when
  // their moves are entered by hand, so the board answers that side rather
  // than the player's own alone.
  const sideToMove: Side = isBlackToMoveFromFen(position.fen)
    ? "black"
    : "white";
  const offerAnswer =
    countCurrentMoveMistakes(state.log) >= DONT_KNOW_PROMPT_THRESHOLD;
  const feedback = state.lastFeedback;

  // An opened board closes once the game moves on, as an AI game's closes
  // once the player's move is accepted: each look is at one position.
  const advance = (next: RecallState) => {
    if (next.index !== state.index) {
      setRevealed(false);
      setExpanded(false);
    }
    setState(next);
  };

  // A wrong move blinks the result line. The line's words alone cannot be
  // relied on to change: a refused move stays in the keypad, so the same
  // one sent again writes the same sentence, and the error vibration would
  // then be the only sign that it was graded a second time. The blink is a
  // fade, not a movement, so it plays under Reduce Motion as well.
  const blinkFeedback = () => {
    feedbackOpacity.stopAnimation();
    feedbackOpacity.setValue(FEEDBACK_BLINK_OPACITY);
    Animated.timing(feedbackOpacity, {
      toValue: 1,
      duration: FEEDBACK_BLINK_MS,
      useNativeDriver: true,
    }).start();
  };

  // A move from the keypad or from the board, graded alike. A wrong one
  // made on the enlarged board shrinks it, since that board lies over the
  // result line that says so; it stays open, at the fitted size.
  const handleSubmit = (san: string) => {
    const next = submitRecallMove(state, san);
    answerHaptics(next.lastFeedback?.type === "correct");
    if (next.index === state.index) {
      setExpanded(false);
      blinkFeedback();
    }
    advance(next);
  };

  // A cover put on or taken off starts from the covered board, so an open
  // peek never carries over into a mode chosen to hide it.
  const changeBoardVisibility = (visibility: BoardVisibility) => {
    setRevealed(false);
    setExpanded(false);
    onBoardVisibilityChange(visibility);
  };

  // The eye badge on an open board covers it again before the next move
  // does, as in an AI game, so a player who has looked can go back to
  // recalling blind on the same position.
  const hideBoard = () => {
    setRevealed(false);
    setExpanded(false);
  };

  const changeAutoOpponent = (on: boolean) => {
    onAutoOpponentChange(on);
    advance(setAutoOpponent(state, on));
  };

  const confirmAutoFillAll = () =>
    Alert.alert(
      t("recall.confirmAutoFillAllTitle"),
      t("recall.confirmAutoFillAllMessage"),
      [
        { text: t("recall.cancel"), style: "cancel" },
        {
          text: t("recall.autoFillAll"),
          onPress: () => setState((s) => autoFillAll(s)),
        },
      ],
    );

  const footerButtons = (
    <>
      <Button
        title={offerAnswer ? t("recall.revealAnswer") : t("recall.dontKnow")}
        icon="help-circle"
        variant={offerAnswer ? "primary" : "outline"}
        size="lg"
        onPress={() => advance(revealRecallMove(state))}
        style={styles.footerButton}
        testID="recall-dont-know"
      />
      {state.dontKnowCount >= AUTO_FILL_ALL_THRESHOLD && (
        <Button
          title={t("recall.autoFillAll")}
          icon="checkmark"
          variant="outline"
          size="lg"
          onPress={confirmAutoFillAll}
          style={styles.footerButton}
          testID="recall-auto-fill-all"
        />
      )}
    </>
  );

  return (
    // The footer pads the home indicator itself (`BottomBar`); without
    // it, the scrolling content does.
    <Screen edges={[]}>
      <View style={styles.body} onLayout={measure("screen")}>
        <ScrollView
          scrollEnabled={!pieceHeld}
          style={styles.scrollView}
          contentContainerStyle={[
            styles.content,
            !pinFooter && {
              paddingBottom: unpinnedPaddingBottom,
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.progressRow} onLayout={measure("progress")}>
            <View style={styles.progress}>
              <ProgressBar current={state.index} total={moves.length} inline />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("recall.autoOpponentMoves")}
              accessibilityState={{ checked: state.autoOpponent }}
              onPress={() => setSettingsOpen(true)}
              hitSlop={CHIP_HIT_SLOP}
              style={({ pressed }) => [
                styles.chip,
                {
                  backgroundColor: pressed ? colors.muted : colors.background,
                  borderColor: colors.panelBorder,
                },
              ]}
              testID="recall-auto-opponent-chip"
            >
              <Text
                numberOfLines={1}
                style={[styles.chipText, { color: colors.foreground }]}
              >
                {state.autoOpponent
                  ? t("practice.recall.opponentAuto")
                  : t("practice.recall.opponentManual")}
              </Text>
              <Ionicons
                name="chevron-down"
                size={14}
                color={colors.mutedForeground}
              />
            </Pressable>
          </View>

          <View
            onLayout={(e) => setBoardTop(e.nativeEvent.layout.y)}
            style={styles.board}
          >
            <InlineBoard
              fen={position.fen}
              moves={played}
              startingFen={startingFen}
              playerColor={playerColor}
              flipped={flipped}
              revealed={revealed}
              onReveal={() => {
                setRevealed(true);
                setExpanded(true);
              }}
              onHide={hideBoard}
              thinking={false}
              announcedAiMove={null}
              onMove={handleSubmit}
              movableColor={sideToMove}
              onDragActiveChange={setPieceHeld}
              maxSize={boardMaxSize}
            />
          </View>

          {/* One line kept whether or not there is a result, so the keypad
            does not move under the player's finger from one move to the
            next. */}
          <Animated.View
            onLayout={measure("feedback")}
            style={[
              styles.feedbackRow,
              { opacity: feedbackOpacity },
              // The empty line keeps the height a result line takes at the
              // current text size, which scales its `lineHeight` too, so the
              // board is not refitted when the first result appears.
              { minHeight: FEEDBACK_LINE_HEIGHT * fontScale },
            ]}
          >
            {/* A wrong move leads with a warning mark, as the web's title. */}
            {feedback?.type === "incorrect" && <WarningMark size={14} />}
            <Text
              numberOfLines={1}
              accessibilityLiveRegion="polite"
              style={[
                styles.feedback,
                {
                  color:
                    feedback?.type === "incorrect"
                      ? feedbackColors.error
                      : feedback?.type === "correct"
                        ? feedbackColors.success
                        : colors.mutedForeground,
                },
              ]}
              testID="recall-feedback"
            >
              {feedback ? recallFeedbackTitle(feedback, t) : ""}
            </Text>
          </Animated.View>

          <View
            onLayout={(e) => {
              measure("keypad")(e);
              setKeypadTop(e.nativeEvent.layout.y);
            }}
          >
            <ButtonInput
              fen={position.fen}
              onSubmit={handleSubmit}
              onEdit={() => setExpanded(false)}
            />
          </View>
          {!pinFooter && (
            <View style={[styles.footer, styles.inlineFooter]}>
              {footerButtons}
            </View>
          )}

          {revealed && expanded && boardTop !== null && keypadTop !== null && (
            <ExpandedBoard
              top={boardTop}
              bottom={keypadTop}
              fitted={boardMaxSize}
              fen={position.fen}
              moves={played}
              startingFen={startingFen}
              playerColor={playerColor}
              flipped={flipped}
              onMove={handleSubmit}
              movableColor={sideToMove}
              onDragActiveChange={setPieceHeld}
              onHide={hideBoard}
            />
          )}
        </ScrollView>

        {pinFooter && (
          <View onLayout={measure("footer")}>
            <BottomBar style={styles.footer}>{footerButtons}</BottomBar>
          </View>
        )}
      </View>

      <BottomSheet
        visible={movesOpen}
        onClose={() => setMovesOpen(false)}
        title={t("recall.moves")}
      >
        <MoveHistory moves={played} startingFen={startingFen} />
      </BottomSheet>
      <BottomSheet
        visible={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        title={t("common.settings")}
      >
        <ListSection>
          <SwitchRow
            label={t("recall.autoOpponentMoves")}
            value={state.autoOpponent}
            onChange={changeAutoOpponent}
            testID="recall-auto-opponent"
          />
          {/* settings.board.boardVisibilities.{always,peek,never} */}
          <SelectRow
            label={t("settings.board.boardVisibility")}
            options={BOARD_VISIBILITY_VALUES}
            value={boardVisibility}
            onChange={changeBoardVisibility}
            formatOption={(v) => t(`settings.board.boardVisibilities.${v}`)}
          />
        </ListSection>
      </BottomSheet>
    </Screen>
  );
}

/**
 * The opened board drawn larger than the fitted one, laid over it from its
 * top edge down to the keypad's top edge (`bottom`): as wide as an AI
 * game's board where that fits, and otherwise as large as the room down to
 * the keypad allows, which is the result line and the gaps around it. The
 * fitted board is smaller than an AI game's (the footer and the progress
 * take the height), but it is only looked at while it is open, so the open
 * one takes the room nothing else needs while it is looked at. It is
 * played on like the fitted one, so a tap on it selects a piece rather
 * than shrinking it. Typing a key (the keypad's `onEdit`) shrinks it back
 * to the fitted size, still open, so the position stays in view while the
 * move is entered (a disambiguated `Nbd2`, say), and so does a wrong move
 * made on it, which uncovers the result line. The next move closes it as
 * usual, and the eye badge on its corner (`onHide`) sooner.
 *
 * It stops at the keypad rather than running on over it. A board ending
 * partway down a key row hides the top of those keys and takes the taps
 * there for itself, so on a typical iPhone
 * the first row's keys could be pressed only on their lower edge. Ending
 * the board on a row boundary inside the keypad would need the keypad's
 * row heights, which are `ButtonInput`'s own layout; the keypad's top edge
 * is measured here, so no key is ever covered whatever the keypad looks
 * like.
 *
 * It is the last child of the scrolling column, positioned in it, so it
 * is drawn over the result line and takes the touches there itself; a
 * board overflowing its own parent would let them through on Android.
 * Where that gains less than `EXPAND_THRESHOLD` over the fitted board,
 * there is nothing worth expanding, and it draws nothing.
 */
function ExpandedBoard({
  top,
  bottom,
  fitted,
  fen,
  moves,
  startingFen,
  playerColor,
  flipped,
  onMove,
  movableColor,
  onDragActiveChange,
  onHide,
}: {
  top: number;
  /** The keypad's top edge, in the same column coordinates as `top`. */
  bottom: number;
  fitted: number | undefined;
  fen: string;
  moves: AlgebraicNotation[];
  startingFen: string | undefined;
  playerColor: Side;
  flipped: boolean;
  onMove: (san: string) => void;
  movableColor: Side;
  onDragActiveChange: (active: boolean) => void;
  /** Covers the board again; drawn as the fitted board's eye badge. */
  onHide: () => void;
}) {
  const fullSize = useChessBoardSize();
  const lastMove = useMemo(() => {
    try {
      return getLastMoveDetails(moves, startingFen);
    } catch {
      return null;
    }
  }, [moves, startingFen]);

  const size = Math.min(fullSize, Math.floor(bottom - top));
  if (fitted === undefined || fitted >= size - EXPAND_THRESHOLD) {
    return null;
  }
  return (
    <View pointerEvents="box-none" style={[styles.expanded, { top }]}>
      <View testID="recall-expanded-board">
        <ChessBoard
          fen={fen}
          flipped={flipped}
          playerColor={playerColor}
          lastMove={lastMove}
          maxSize={size}
          onMove={onMove}
          movableColor={movableColor}
          onDragActiveChange={onDragActiveChange}
        />
        {/* The fitted board's badge lies under this board, so it is drawn
            again here. The board ends at most at the keypad's top edge,
            so the badge reaches no further down than that edge and covers
            no key. */}
        <HideBoardBadge
          onPress={onHide}
          maxDrop={Math.floor(bottom - top) - size}
        />
      </View>
    </View>
  );
}

/** Below this much gain the fitted board is shown as it is, not expanded. */
const EXPAND_THRESHOLD = 24;

/**
 * The result line's height at the default text size, kept whether or not a
 * result is showing. The system text size scales it, so `fitBoard` takes
 * the measured line rather than this.
 */
const FEEDBACK_LINE_HEIGHT = 20;

/**
 * The blink a wrong move gives the result line: it drops to this opacity
 * and fades back over this long. Dim enough and slow enough to be seen out
 * of the corner of the eye from the keypad, short enough to be over before
 * the next move can be entered.
 */
const FEEDBACK_BLINK_OPACITY = 0.25;
const FEEDBACK_BLINK_MS = 350;

const CONTENT_PADDING_TOP = spacing.sm;
const CONTENT_PADDING_BOTTOM = spacing.md;
const CONTENT_GAP = spacing.sm;

/** The column's unmeasured height: its padding and three gaps. */
const FIXED_HEIGHT =
  CONTENT_PADDING_TOP + CONTENT_PADDING_BOTTOM + CONTENT_GAP * 3;

/** Brings the chip's touch area to the 44pt minimum. */
const CHIP_HIT_SLOP = { top: 8, bottom: 8, left: 4, right: 4 };

const styles = StyleSheet.create({
  body: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
  },
  // The AI game's spacing: the board and the keypad fit one phone screen.
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: CONTENT_PADDING_TOP,
    paddingBottom: CONTENT_PADDING_BOTTOM,
    gap: CONTENT_GAP,
  },
  headerButtons: {
    flexDirection: "row",
    alignItems: "center",
  },
  progressRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  progress: {
    flex: 1,
  },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: 28,
    paddingHorizontal: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.full,
    flexShrink: 1,
  },
  chipText: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    flexShrink: 1,
  },
  feedbackRow: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: spacing.xs,
  },
  feedback: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    lineHeight: FEEDBACK_LINE_HEIGHT,
    textAlign: "center",
  },
  footer: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  // Out of the column's margins to `boardSideInset`, as the AI game's
  // board, where the fitted height leaves it the width. A margin is still
  // only layout, so this view is flattened away as before (see
  // `expanded`).
  board: {
    marginHorizontal: boardBleed,
  },
  expanded: {
    position: "absolute",
    left: 0,
    right: 0,
    alignItems: "center",
    // Above the fitted board, which `InlineBoard` raises (`zIndex` 1, for
    // the badge hung off its corner). The view wrapping that board here
    // only measures it and is flattened away, so the two boards are ordered
    // against each other. Without this the first opening still came out
    // right, but from the second on (after a move) the fitted board was
    // drawn over this one, its squares showing inside the larger board's
    // outer files and ranks.
    zIndex: 2,
  },
  inlineFooter: {
    marginTop: spacing.md,
  },
  footerButton: {
    flex: 1,
    flexBasis: 0,
    paddingHorizontal: spacing.sm,
  },
});
