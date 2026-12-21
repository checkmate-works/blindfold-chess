import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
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
  type MoveLogEntry,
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
  SessionPanes,
  SessionScreen,
  Snackbar,
  SwitchRow,
} from "../../../../components";
import {
  InlineBoard,
  MoveHistory,
} from "../../../../features/ai-game/components";
import {
  MoveInputDock,
  useMoveInput,
  type MoveInputSource,
} from "../../../../features/move-input";
import { ReplyStatus } from "../../../../features/puzzle/components/ReplyStatus";
import {
  DONT_KNOW_EMPHASIS_THRESHOLD,
  DontKnowButton,
} from "../../../../features/recall/components/DontKnowButton";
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
import { SessionTopBar } from "../../../../navigation/SessionTopBar";
import { useReturnToGame } from "../../../../navigation/use-return-to-game";
import { useCloseSession } from "../../../../navigation/use-close-session";
import { useHandOffOnce } from "../../../../navigation/use-hand-off-once";
import { boardSideInset, spacing } from "../../../../theme";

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
   * their own, with the switch out of sight behind the top row's gear, read
   * as the app playing by itself. Starting from the saved setting, off
   * until the player turns it on on the setup screen or in the gear's
   * sheet, makes auto-fill something they chose.
   */
  auto?: string;
};

/**
 * Recall (the web's `/practice/recall/session`), laid out as a puzzle
 * session so the two read as one screen: the AI game's top row
 * (`SessionTopBar`), whose status says it is the player's turn and then
 * shows the latest move (`ReplyStatus`, puzzle's), the covered board and
 * the move input dock under it (`MoveInputDock`, the AI game's: keypad,
 * field and voice), and an uncovered board is played on, a move made there
 * being graded like one entered in the dock.
 *
 * Grading is told as a puzzle tells it. A right move is the vibration and
 * the game going on: the top row then shows the opponent's auto-filled reply
 * (flashing, with a tap, as a puzzle's reply does) or, with the opponent's
 * moves entered by hand, the move just entered as "Last move". A wrong move
 * is named in a snackbar whose "Edit" empties the dock's field, and "I don't
 * know" names the answer in one. There is no result line under the board:
 * it said "Nf3 is correct" under a board that had already moved on, in a
 * place the puzzle session leaves empty.
 * The moves entered so far are off the screen, behind the list icon in the
 * top row, as an AI game's are: a list always in view is the game written
 * out.
 *
 * The board is as wide as an AI game's, so moving between the two does not
 * change its size, and the dock, whose panel and footer are the old
 * keypad's height, still fits a 6.3-inch iPhone's screen under it, but
 * only with nothing between the top row and the board: under a stack
 * header, with the latest move in a row of its own over the board, the
 * dock had to be scrolled to. Everything else is therefore in the top row:
 * the progress is the status's second line, "I don't know" is the light
 * bulb leading the row's buttons (`DontKnowButton`, which fills in once the
 * player is stuck on a move), and "Auto-fill All", offered from the second
 * "I don't know", is in the gear's sheet.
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
 *
 * The dock is wired through `useMoveInput`, as on every screen that asks for
 * a move, so the keypad, the voice panel and their settings are the AI
 * game's. A move is graded and the answer handed back (`onSubmit` returns
 * whether it was right): a legal but wrong move leaves the position as it
 * was, so a typed one stays in the field and, after a spoken one, the
 * microphone says it was not the move and listens again in the same
 * position; told nothing, it would wait for a position that never comes.
 * Read aloud are the opponent's moves the run plays by itself ("Your
 * opponent played …") and the moves the player entered and got right ("You
 * played …"), the opponent's included when those are entered by hand; a
 * move "I don't know" gave is not, since the player did not play it and the
 * snackbar already shows it. Voice is open only while this screen is the
 * one in front: a recall opened over an AI game leaves the game's dock
 * deaf.
 *
 * The parts are handed to `SessionPanes`: on a tablet on its side the
 * board has the left of the window to itself, and the dock and the
 * snackbar are in the pane beside it, under the top row, which runs across
 * the window. The side
 * margins are therefore each part's own and not the column's, whose style
 * is not applied there, and the rows are spaced by their own top margins.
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
  // The "Auto-fill All" confirmation is up. State, not a ref: the dock reads
  // it while rendering, to close the microphone under the dialog.
  const [autoFillPromptOpen, setAutoFillPromptOpen] = useState(false);
  // The move the player entered and got right, with the position it led to
  // (`ply`, the run's `index` after it and any auto-filled reply). It is
  // their own move to read aloud only while the run stands there: one step
  // that only played the opponent's move (the auto-fill switch turned on at
  // their turn) or gave an answer moves `index` on and leaves it behind.
  // Not derived from the log, where a right move followed by the auto-filled
  // reply reads the same as one followed by the switch turned on later.
  const [ownEntry, setOwnEntry] = useState<{
    move: string;
    ply: number;
  } | null>(null);
  const insets = useSafeAreaInsets();
  // The snackbar's subject while it is up: the last wrong move or the
  // answer "I don't know" gave. `count` keys the snackbar, so a second
  // wrong move, even the same one again, shows a new one with its own full
  // timeout. `typed` says whether a wrong move was typed in the dock's
  // field, the only place "Edit" can empty (a spoken move played at once,
  // or one made on the board, left nothing there).
  const [notice, setNotice] = useState<{
    message: string;
    count: number;
    typed: boolean;
  } | null>(null);

  // The mistakes on the move being asked for; "I don't know" in the top row
  // stands out once there are enough of them.
  const currentMistakes = countCurrentMoveMistakes(state.log);
  const offerAnswer = currentMistakes >= DONT_KNOW_PROMPT_THRESHOLD;

  const complete = isRecallComplete(state);
  useHandOffOnce(complete, () => {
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
  });

  const position = positions[state.index] ?? positions[positions.length - 1];

  // An opened board closes once the game moves on, as an AI game's closes
  // once the player's move is accepted: each look is at one position.
  const advance = useCallback(
    (next: RecallState) => {
      if (next.index !== state.index) setRevealed(false);
      setState(next);
    },
    [state.index],
  );

  const showNotice = useCallback(
    (next: RecallState, typed: boolean) => {
      const message = next.lastFeedback
        ? recallNoticeMessage(next.lastFeedback, t)
        : null;
      setNotice((prev) =>
        message === null
          ? null
          : { message, count: (prev?.count ?? 0) + 1, typed },
      );
    },
    [t],
  );

  // A move from the dock (typed, spoken, or heard into the field and then
  // submitted) or from the board, graded alike. A right move makes the last
  // wrong one, or the last answer shown, old news. Returns whether it was
  // right: a wrong move is legal yet leaves the position as it was, and the
  // dock keeps a typed one in the field and listens again after a spoken
  // one only when told so.
  const handleSubmit = useCallback(
    (san: string, typed: boolean): boolean => {
      const next = submitRecallMove(state, san);
      const correct = next.lastFeedback?.type === "correct";
      answerHaptics(correct);
      showNotice(next, typed);
      if (correct && next.lastFeedback) {
        setOwnEntry({ move: next.lastFeedback.move, ply: next.index });
      }
      advance(next);
      return correct;
    },
    [state, showNotice, advance],
  );

  // Only a move typed in the field can be put back there by "Edit"; a
  // spoken move played the moment it was heard left the field empty.
  const submitDockMove = useCallback(
    (san: AlgebraicNotation, source: MoveInputSource) =>
      handleSubmit(san, source === "typed"),
    [handleSubmit],
  );
  // A key that changes the typed move, or a heard move put in the field,
  // takes away the snackbar about the previous one.
  const dropNotice = useCallback(() => setNotice(null), []);

  // The opponent's moves read aloud are the ones the run plays by itself
  // (`auto` in the log; "Auto-fill All" ends the run, so its moves never
  // reach the dock). The log only grows, so their count rises by exactly
  // one per such move: turning the auto-fill switch off changes nothing,
  // and turning it on at the opponent's turn plays, and reads, one.
  const shown = lastRecallMove(state.log);
  const opponentMove = useMemo(() => lastAutoMove(state.log), [state.log]);
  const input = useMoveInput({
    fen: position.fen,
    // The run is over once `complete`; the screen hands off to the summary
    // in the same render, and the microphone must not open over it.
    enabled: !complete,
    // The moves sheet, the gear's sheet and the "Auto-fill All"
    // confirmation: a word said while one of them is up is not a move.
    suspended: movesOpen || settingsOpen || autoFillPromptOpen,
    onSubmit: submitDockMove,
    onEdit: dropNotice,
    ply: state.index,
    ownMove: ownEntry?.ply === state.index ? ownEntry.move : null,
    opponentMoveSignal: shown?.replyCount ?? 0,
    opponentMove,
  });

  if (complete) return <Screen edges={[]}>{null}</Screen>;

  const played = moves.slice(0, state.index);
  // The move asked for is the side to move's, which is the opponent's when
  // their moves are entered by hand, so the board answers that side rather
  // than the player's own alone.
  const sideToMove: Side = isBlackToMoveFromFen(position.fen)
    ? "black"
    : "white";

  const dontKnow = () => {
    // A move typed for the position the answer just left would not fit
    // the next one.
    input.clear();
    const next = revealRecallMove(state);
    showNotice(next, false);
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
    setAutoFillPromptOpen(true);
    Alert.alert(
      t("recall.confirmAutoFillAllTitle"),
      t("recall.confirmAutoFillAllMessage"),
      [
        {
          text: t("recall.cancel"),
          style: "cancel",
          onPress: () => setAutoFillPromptOpen(false),
        },
        {
          text: t("recall.autoFillAll"),
          onPress: () => {
            setAutoFillPromptOpen(false);
            setState((s) => autoFillAll(s));
          },
        },
      ],
      // Android closes the dialog on a tap outside it too.
      { cancelable: true, onDismiss: () => setAutoFillPromptOpen(false) },
    );
  };

  return (
    // The scrolling content pads the home indicator itself, so a column
    // taller than the screen scrolls its last row clear of it. The top
    // inset is padded from the provider's value, as the AI game pads it: in
    // a header-less screen of the full-screen session modal the view's own
    // top inset comes out as 0 on iOS.
    <SessionScreen edges={["left", "right"]} style={{ paddingTop: insets.top }}>
      <SessionTopBar>
        <View style={styles.topRow}>
          <ReplyStatus
            opponentColor={shown?.side === "black" ? "b" : "w"}
            move={shown?.move ?? null}
            replyCount={shown?.replyCount ?? 0}
            label={shown?.auto === false ? t("recall.lastMove") : undefined}
            progress={
              <View style={styles.progress}>
                <ProgressBar
                  current={state.index}
                  total={moves.length}
                  inline
                />
              </View>
            }
            progressLabel={`${state.index} / ${moves.length}`}
          />
          <DontKnowButton
            label={
              offerAnswer ? t("recall.revealAnswer") : t("recall.dontKnow")
            }
            emphasized={currentMistakes >= DONT_KNOW_EMPHASIS_THRESHOLD}
            onPress={dontKnow}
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
      </SessionTopBar>
      <View style={styles.body}>
        <SessionPanes
          scroll={{
            scrollEnabled: !pieceHeld,
            style: styles.scrollView,
            showsVerticalScrollIndicator: false,
            keyboardShouldPersistTaps: "handled",
            // The move field takes the system keyboard too: this lifts the
            // dock's footer above it on iOS (Android resizes the window).
            automaticallyAdjustKeyboardInsets: true,
          }}
          style={[
            styles.content,
            {
              paddingBottom: Math.max(insets.bottom, CONTENT_PADDING_BOTTOM),
            },
          ]}
          boardStyle={styles.board}
          board={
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
          }
          // Over the scrolling column's bottom edge, as the puzzle
          // session's; beside the board it is under the dock.
          footer={
            notice && (
              <Snackbar
                key={notice.count}
                message={notice.message}
                actionLabel={
                  notice.typed ? t("buttonInput.action.restore") : undefined
                }
                onAction={input.clear}
                // Only its own: one still fading out as the next one comes
                // in must not take the new snackbar with it.
                onDismiss={() => {
                  const { count } = notice;
                  setNotice((prev) => (prev?.count === count ? null : prev));
                }}
              />
            )
          }
        >
          <View style={styles.controls}>
            <MoveInputDock {...input.dock} />
          </View>
        </SessionPanes>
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
    </SessionScreen>
  );
}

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
  // The AI game's spacing: the board and the dock fit one phone screen.
  content: {
    paddingTop: CONTENT_PADDING_TOP,
    paddingBottom: CONTENT_PADDING_BOTTOM,
  },
  controls: {
    paddingHorizontal: spacing.lg,
    marginTop: CONTENT_GAP,
  },
  // The status sits between the × and the buttons, as in an AI game's top
  // row, which it takes whole so the status can centre in what is left.
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "stretch",
    gap: spacing.xs,
  },
  // At most wide enough for "120 / 120" and a short track beside it; on a
  // 375pt phone the status has about that much room beside the × and the
  // four buttons.
  progress: {
    width: "100%",
    maxWidth: 104,
  },
  // The narrow `boardSideInset` margin, as the AI game's board. Raised as
  // `InlineBoard` raises itself, for the hide badge that hangs over the
  // gap to the dock. First in the column, under its top padding, as the AI
  // game's.
  board: {
    marginHorizontal: boardSideInset,
    zIndex: 1,
  },
  autoFillAll: {
    marginTop: spacing.md,
  },
});

/**
 * The latest move the run played by itself for the opponent (`auto`), or
 * `null` before any: what "Your opponent played …" names when one is added.
 */
function lastAutoMove(log: readonly MoveLogEntry[]): string | null {
  for (let i = log.length - 1; i >= 0; i--) {
    if (log[i].status === "auto") return log[i].move;
  }
  return null;
}
