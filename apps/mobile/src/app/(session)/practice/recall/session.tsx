import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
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
  Snackbar,
  SwitchRow,
} from "../../../../components";
import {
  ButtonInput,
  InlineBoard,
  MoveHistory,
  type ButtonInputHandle,
} from "../../../../features/ai-game/components";
import { OpponentReplyStrip } from "../../../../features/puzzle/components/OpponentReplyStrip";
import { DontKnowButton } from "../../../../features/recall/components/DontKnowButton";
import {
  lastRecallMove,
  recallNoticeMessage,
} from "../../../../features/recall/lib/feedback";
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
import { boardBleed, spacing } from "../../../../theme";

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
   * the saved setting says; absent, the saved setting applies. Only "Play
   * again" passes it, with the state the run ended in, so a switch flipped
   * during the run carries over to the next one.
   *
   * A recall opened from a game (the AI game's moves sheet, a saved game)
   * passes nothing, unlike the web's game recall link
   * (`autoOpponent=true`): moves the player did not enter appearing on
   * their own, with the switch out of sight behind the header's gear, read
   * as the app playing by itself. Starting from the saved setting, off
   * until the player turns it on on the setup screen or in the gear's
   * sheet, makes auto-fill something they chose.
   */
  auto?: string;
};

/**
 * Recall (the web's `/practice/recall/session`), laid out as a puzzle
 * session so the two read as one screen: the row over the board that waits
 * for the player's move and then shows the latest one
 * (`OpponentReplyStrip`, puzzle's), the covered board and the SAN keypad,
 * and an uncovered board is played on, a move made there being graded like
 * one typed on the keypad.
 *
 * Grading is told as a puzzle tells it. A right move is the vibration and
 * the game going on: the row then shows the opponent's auto-filled reply
 * (flashing, with a tap, as a puzzle's reply does) or, with the opponent's
 * moves entered by hand, the move just entered as "Last move". A wrong move
 * is named in a snackbar whose "Edit" empties the keypad, and "I don't
 * know" names the answer in one. There is no result line under the board:
 * it said "Nf3 is correct" under a board that had already moved on, in a
 * place the puzzle session leaves empty.
 * The moves entered so far are off the screen, behind the list icon in the
 * header, as an AI game's are: a list always in view is the game written
 * out.
 *
 * The board is as wide as an AI game's, so moving between the two does not
 * change its size, and the keypad's submit row still fits a 6.3-inch
 * iPhone's screen under it. That leaves no room for anything else in the
 * column: the progress is the header's title, "I don't know" is the
 * question mark leading the header's buttons (`DontKnowButton`, which
 * fills in once the player is stuck on a move), and "Auto-fill All",
 * offered from the second "I don't know", is in the gear's sheet.
 *
 * "Auto-fill opponent's moves" is a setting, not something pressed every
 * move, so it is in the gear's sheet too, for a change of mind mid-run;
 * it is chosen in plain view on the setup screen. It is remembered on the
 * device (`useRecallSettings`), so the next recall, from the setup or from
 * a game, starts where the player left it (`Params.auto`).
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
  const inputRef = useRef<ButtonInputHandle>(null);
  // The snackbar's subject while it is up: the last wrong move or the
  // answer "I don't know" gave. `count` keys the snackbar, so a second
  // wrong move, even the same one again, shows a new one with its own full
  // timeout. `typed` says whether a wrong move came from the keypad, the
  // only place "Edit" can empty.
  const [notice, setNotice] = useState<{
    message: string;
    count: number;
    typed: boolean;
  } | null>(null);

  // The mistakes on the move being asked for; "I don't know" in the header
  // stands out once there are enough of them.
  const currentMistakes = countCurrentMoveMistakes(state.log);
  const offerAnswer = currentMistakes >= DONT_KNOW_PROMPT_THRESHOLD;
  // The header is set up before the handlers below exist, so it calls the
  // latest one through this ref rather than a stale copy of the state.
  const dontKnowRef = useRef(() => {});

  useLayoutEffect(() => {
    navigation.setOptions({
      // The progress takes the title's place, so the column under the
      // header holds no row above the board.
      headerTitle: () => (
        <View style={styles.headerProgress}>
          <ProgressBar current={state.index} total={moves.length} inline />
        </View>
      ),
      headerRight: () => (
        <View style={styles.headerButtons}>
          <DontKnowButton
            label={
              offerAnswer ? t("recall.revealAnswer") : t("recall.dontKnow")
            }
            emphasized={currentMistakes >= DONT_KNOW_EMPHASIS_THRESHOLD}
            onPress={() => dontKnowRef.current()}
            testID="recall-dont-know"
          />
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
  }, [
    navigation,
    t,
    boardVisibility,
    state.index,
    moves.length,
    offerAnswer,
    currentMistakes,
  ]);

  const complete = isRecallComplete(state);
  const handedOff = useRef(false);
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
  const shown = lastRecallMove(state.log);

  // An opened board closes once the game moves on, as an AI game's closes
  // once the player's move is accepted: each look is at one position.
  const advance = (next: RecallState) => {
    if (next.index !== state.index) setRevealed(false);
    setState(next);
  };

  const showNotice = (next: RecallState, typed: boolean) => {
    const message = next.lastFeedback
      ? recallNoticeMessage(next.lastFeedback, t)
      : null;
    setNotice((prev) =>
      message === null
        ? null
        : { message, count: (prev?.count ?? 0) + 1, typed },
    );
  };

  dontKnowRef.current = () => {
    // A move typed for the position the answer just left would not fit
    // the next one.
    inputRef.current?.clear();
    const next = revealRecallMove(state);
    showNotice(next, false);
    advance(next);
  };

  // A move from the keypad (`typed`) or from the board, graded alike. A
  // right move makes the last wrong one, or the last answer shown, old news.
  const handleSubmit = (san: string, typed: boolean) => {
    const next = submitRecallMove(state, san);
    answerHaptics(next.lastFeedback?.type === "correct");
    showNotice(next, typed);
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
            <View style={styles.strip}>
              <OpponentReplyStrip
                opponentColor={shown?.side === "black" ? "b" : "w"}
                move={shown?.move ?? null}
                replyCount={shown?.replyCount ?? 0}
                done={0}
                total={null}
                label={shown?.auto === false ? t("recall.lastMove") : undefined}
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
                onMove={(san) => handleSubmit(san, false)}
                movableColor={sideToMove}
                onDragActiveChange={setPieceHeld}
              />
            </View>

            <ButtonInput
              ref={inputRef}
              fen={position.fen}
              onSubmit={(san) => handleSubmit(san, true)}
              onEdit={() => setNotice(null)}
            />
          </ScrollView>
          {/* Over the scrolling column, as the puzzle session's. */}
          {notice && (
            <Snackbar
              key={notice.count}
              message={notice.message}
              actionLabel={
                notice.typed ? t("buttonInput.action.restore") : undefined
              }
              onAction={() => inputRef.current?.clear()}
              // Only its own: one still fading out as the next one comes in
              // must not take the new snackbar with it.
              onDismiss={() => {
                const { count } = notice;
                setNotice((prev) => (prev?.count === count ? null : prev));
              }}
            />
          )}
        </View>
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
 * Wrong attempts on the current move from which the header's "I don't
 * know" is filled in to stand out. One below the shared
 * `DONT_KNOW_PROMPT_THRESHOLD`, at which its label becomes "Show answer":
 * the icon is easy to miss, so it is pointed out one wrong move before the
 * answer is offered, while the player may still want to keep trying.
 */
const DONT_KNOW_EMPHASIS_THRESHOLD = DONT_KNOW_PROMPT_THRESHOLD - 1;

const CONTENT_PADDING_TOP = spacing.sm;
const CONTENT_PADDING_BOTTOM = spacing.md;
const CONTENT_GAP = spacing.sm;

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
  // Wide enough for "120 / 120" and a short track beside it on a 375pt
  // phone, where the title has the room the four header buttons leave.
  headerProgress: {
    width: 104,
  },
  headerButtons: {
    flexDirection: "row",
    alignItems: "center",
  },
  // As wide as the board under it, as the puzzle session's strip: a
  // bordered card whose edges stop short of the board's reads as
  // misaligned.
  strip: {
    marginHorizontal: boardBleed,
  },
  // Out of the column's margins to `boardSideInset`, as the AI game's
  // board. Raised as `InlineBoard` raises itself, for the hide badge that
  // hangs over the gap to the keypad.
  board: {
    marginHorizontal: boardBleed,
    zIndex: 1,
  },
  autoFillAll: {
    marginTop: spacing.md,
  },
});
