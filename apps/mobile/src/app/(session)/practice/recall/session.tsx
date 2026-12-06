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
} from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import {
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
  InlineBoard,
  MoveHistory,
} from "../../../../features/ai-game/components";
import { DontKnowButton } from "../../../../features/recall/components/DontKnowButton";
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
 * the latest move's result and the SAN keypad, and an uncovered board is
 * played on, a move made there being graded like one typed on the keypad.
 * The moves entered so far are off the screen, behind the list icon in the
 * header, as an AI game's are: a list always in view is the game written
 * out.
 *
 * The board is as wide as an AI game's, so moving between the two does not
 * change its size. To leave it that height, nothing is pinned under the
 * keypad: "I don't know" is the question mark at the end of the progress
 * row (`DontKnowButton`, which grows into a labelled pill once the player
 * is stuck on a move), and "Auto-fill All", offered from the second
 * "I don't know", is in the gear's sheet.
 *
 * "Auto-fill opponent's moves" is a setting, not something pressed every
 * move, so it is in the gear's sheet too; the chip beside the progress
 * keeps its state in view and opens the same sheet. It is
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
  // A piece is held on the board: the column stops scrolling under it.
  const [pieceHeld, setPieceHeld] = useState(false);
  const [flipped, setFlipped] = useState(playerColor === "black");
  const [movesOpen, setMovesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const insets = useSafeAreaInsets();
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
  const currentMistakes = countCurrentMoveMistakes(state.log);
  const offerAnswer = currentMistakes >= DONT_KNOW_PROMPT_THRESHOLD;
  const feedback = state.lastFeedback;

  // An opened board closes once the game moves on, as an AI game's closes
  // once the player's move is accepted: each look is at one position.
  const advance = (next: RecallState) => {
    if (next.index !== state.index) setRevealed(false);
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

  // A move from the keypad or from the board, graded alike.
  const handleSubmit = (san: string) => {
    const next = submitRecallMove(state, san);
    answerHaptics(next.lastFeedback?.type === "correct");
    if (next.index === state.index) blinkFeedback();
    advance(next);
  };

  // A cover put on or taken off starts from the covered board, so an open
  // peek never carries over into a mode chosen to hide it.
  const changeBoardVisibility = (visibility: BoardVisibility) => {
    setRevealed(false);
    onBoardVisibilityChange(visibility);
  };

  // The eye badge on an open board covers it again before the next move
  // does, as in an AI game, so a player who has looked can go back to
  // recalling blind on the same position.
  const hideBoard = () => setRevealed(false);

  const changeAutoOpponent = (on: boolean) => {
    onAutoOpponentChange(on);
    advance(setAutoOpponent(state, on));
  };

  // From the gear's sheet: it is closed first, so the alert is not drawn
  // over a sheet that would still be open once it is answered.
  const confirmAutoFillAll = () => {
    setSettingsOpen(false);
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
  };

  return (
    // The scrolling content pads the home indicator itself, so a column
    // taller than the screen scrolls its last row clear of it.
    <Screen edges={[]}>
      <View style={styles.body}>
        <ScrollView
          scrollEnabled={!pieceHeld}
          style={styles.scrollView}
          contentContainerStyle={[
            styles.content,
            {
              paddingBottom: Math.max(insets.bottom, CONTENT_PADDING_BOTTOM),
            },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.progressRow}>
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
            <DontKnowButton
              label={
                offerAnswer ? t("recall.revealAnswer") : t("recall.dontKnow")
              }
              emphasized={currentMistakes >= DONT_KNOW_EMPHASIS_THRESHOLD}
              onPress={() => advance(revealRecallMove(state))}
              testID="recall-dont-know"
            />
          </View>

          <View style={styles.board}>
            <InlineBoard
              fen={position.fen}
              moves={played}
              startingFen={startingFen}
              playerColor={playerColor}
              flipped={flipped}
              revealed={revealed}
              onReveal={() => setRevealed(true)}
              onHide={hideBoard}
              thinking={false}
              announcedAiMove={null}
              onMove={handleSubmit}
              movableColor={sideToMove}
              onDragActiveChange={setPieceHeld}
            />
          </View>

          {/* One line kept whether or not there is a result, so the keypad
            does not move under the player's finger from one move to the
            next. */}
          <Animated.View
            style={[
              styles.feedbackRow,
              { opacity: feedbackOpacity },
              // The empty line keeps the height a result line takes at the
              // current text size, which scales its `lineHeight` too, so the
              // keypad does not move down when the first result appears.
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

          <ButtonInput fen={position.fen} onSubmit={handleSubmit} />
        </ScrollView>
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
        {state.dontKnowCount >= AUTO_FILL_ALL_THRESHOLD && (
          <Button
            title={t("recall.autoFillAll")}
            icon="checkmark"
            variant="outline"
            onPress={confirmAutoFillAll}
            style={styles.autoFillAll}
            testID="recall-auto-fill-all"
          />
        )}
      </BottomSheet>
    </Screen>
  );
}

/**
 * Wrong attempts on the current move from which "I don't know" turns from
 * a bare icon into a labelled pill. One below the shared
 * `DONT_KNOW_PROMPT_THRESHOLD`, at which its label becomes "Show answer":
 * the icon is easy to miss, so it is pointed out one wrong move before the
 * answer is offered, while the player may still want to keep trying.
 */
const DONT_KNOW_EMPHASIS_THRESHOLD = DONT_KNOW_PROMPT_THRESHOLD - 1;

/**
 * The result line's height at the default text size, kept whether or not a
 * result is showing. The system text size scales it with `fontScale`.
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
  // Out of the column's margins to `boardSideInset`, as the AI game's
  // board. Raised as `InlineBoard` raises itself, for the hide badge that
  // hangs over the gap to the result line.
  board: {
    marginHorizontal: boardBleed,
    zIndex: 1,
  },
  autoFillAll: {
    marginTop: spacing.md,
  },
});
