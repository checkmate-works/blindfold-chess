import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ActivityIndicator, Alert, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";
import {
  countCurrentStepMistakes,
  evaluatePuzzleHint,
  evaluatePuzzleSubmit,
  parseSolutionLines,
  type AcceptedPuzzleOutcome,
  type MoveSquares,
  type SessionState,
} from "@blindfold-chess/features/puzzle";

import {
  Screen,
  SessionPanes,
  SessionScreen,
  Snackbar,
} from "../../../../components";
import {
  MoveInputDock,
  type MoveInputSource,
  useMoveInput,
} from "../../../../features/move-input";
import {
  examProblemOf,
  examRankOf,
} from "@blindfold-chess/features/dojo-journey";
import { OpponentReplyStrip } from "../../../../features/puzzle/components/OpponentReplyStrip";
import { PuzzleBoard } from "../../../../features/puzzle/components/PuzzleBoard";
import { puzzleCloseNeedsConfirm } from "../../../../features/puzzle/close-needs-confirm";
import {
  fetchPuzzle,
  type Puzzle,
} from "../../../../features/puzzle/puzzles-api";
import {
  DONT_KNOW_EMPHASIS_THRESHOLD,
  DontKnowButton,
} from "../../../../features/recall/components/DontKnowButton";
import { answerHaptics } from "../../../../lib/haptics";
import { HeaderIconButton } from "../../../../navigation/HeaderIconButton";
import { SessionCloseButton } from "../../../../navigation/SessionCloseButton";
import { boardSideInset, spacing, useTheme } from "../../../../theme";

/** How long "Correct! 🎉" stays up before the result replaces the session. */
const SOLVED_PAUSE_MS = 900;

/**
 * Solving one puzzle (the web's `/practice/puzzle/[id]/session`), laid out
 * as an AI game and recall are so the three read as one screen: a row for
 * the opponent's reply and the progress (`OpponentReplyStrip`), the board
 * in its place whether or not it is looked at (`PuzzleBoard`), and the move
 * input dock (`MoveInputDock`, through `useMoveInput`), the AI game's: the
 * SAN keypad and its field, or the voice panel. The header carries the
 * puzzle's title and, on its right, the ways out of a stuck position:
 * "Hint" as a light bulb and "Show answer" as a flag.
 *
 * The dock is wired here as on every screen that takes a move, so that a
 * change to entering moves reaches the puzzle too. What is the puzzle's own
 * is that a legal move can be wrong: the submit returns whether the move
 * was taken, and a wrong one leaves the position as it was. A wrong typed
 * move stays in the field; a wrong spoken one is said to be incorrect and
 * the microphone listens again in the same position (it stops after each
 * move it sends and waits for a new position, which a wrong move never
 * brings). The opponent's reply is read aloud as an AI's move is, and
 * "You played …" is said only of a move the player entered (on the keypad,
 * aloud or on the board), never of one a hint played: the player pressed
 * the bulb looking at the screen, where the snackbar names it. The
 * microphone closes while the "Show answer" confirmation is up, so what is
 * said to it is not heard as a move.
 *
 * "Hint" plays only the next move of the line and the opponent's reply
 * (`evaluatePuzzleHint`), then leaves the move after it to the player, so a
 * player who misses one move does not have to give up the whole puzzle;
 * the snackbar names the move it played, since the board may be covered
 * and the strip shows only the reply. A move a hint played earns no EXP
 * (the result screen sends only the moves the player found) and shows in
 * the attempt history as an answer shown. It is recall's "I don't know"
 * (`DontKnowButton`): both give the move the player is stuck on and go on
 * from the next, so the two sessions offer it with the same bulb in the
 * same place, filled in once the current move has been got wrong often
 * enough.
 *
 * "Show answer" gives up and goes to the result, which replays the whole
 * solution. The flag is the glyph chess apps give resigning, which is what
 * it is here. It asks first: the run then earns no EXP, which cannot be
 * taken back, and the flag sits a thumb's width from the bulb.
 *
 * Both used to be a row of labelled buttons under the keypad. They moved to
 * the header so the screen has one place for "help me", as recall has, and
 * the board and the dock fit a phone's screen without a footer to pin.
 * The help ("?") is not in this header: it is on the puzzle list and the
 * puzzle's page, which every free-play run passes through, and a player
 * solving has been there.
 *
 * The title is the puzzle's name, which the native header cuts short with
 * an ellipsis when the buttons leave it no room: the player read it on the
 * puzzle's page, and the screen needs none of it to solve.
 *
 * The covered board is the puzzle as text, the side to move and both
 * sides' pieces: a player solving blind reads it there, and only its
 * "Show Board" button opens the board, which counts as a peek. The opened
 * board is played on too (a tap then the destination, or a drag), graded
 * like a move entered in the dock, as on the web. A right move leaves it
 * open, as on the web and unlike an AI game: peeks count against the run's
 * EXP together with the wrong moves, so closing it after every move would
 * charge a player solving on the board one peek per move of the line where
 * the web charges one. As in an AI game and on the detail page, the eye
 * badge on the opened board's corner covers it again for a player who
 * looked once and wants to go on blind, and the header holds the flip
 * while it is open.
 *
 * The board is an AI game's size, so the three screens' boards match; on a
 * phone too short for it and the dock the column scrolls, as an AI game's
 * does, and lifts the dock's footer above the system keyboard the move
 * field opens. The dock's panels are as tall as the keypad that was here
 * before them, so the board and the margins are the keypad's. There is no
 * result line between the board and the dock as recall has. A wrong move is named in a snackbar ("Rxb2+ is incorrect.
 * Try again."), which tells a misread line from a slipped drag; a typed
 * move stays in the dock's field, and the snackbar's "Edit" empties it for
 * the next try; the first key typed (or a heard move put in the field)
 * takes the snackbar away, since "Edit" would then wipe that key. The
 * solving move is answered over the board
 * itself ("Correct! 🎉").
 *
 * Grading is the web's (`evaluatePuzzleSubmit`): any of the puzzle's
 * alternative lines is accepted until the first right move picks one. The
 * × closes without asking until the player has made a move, then asks as a
 * timed session's does (the web page can be left at any time, but an alert
 * for a board nobody has touched would ask about nothing).
 *
 * A dojo exam run (`exam` param, from `dojo/exams/[rank]`) solves the
 * exam's puzzle instead of fetching one, offers neither "Hint" nor "Show
 * answer" (the exam is to find it), and hands the player's own moves to
 * the result screen, which sends them for grading.
 *
 * The parts are handed to `SessionPanes`: on a tablet on its side the
 * board has the left of the window to itself, and the reply row, the
 * dock and the snackbar are in the pane beside it. The side margins are
 * therefore each part's own and not the column's, whose style is not
 * applied there, and the rows are spaced by their own top margins.
 */
export default function PuzzleSession() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation();
  const params = useLocalSearchParams<{ id: string; exam?: string }>();
  const { id } = params;
  const [exam] = useState(() => {
    const rank = examRankOf(params.exam);
    const problem = examProblemOf(params.exam, "puzzle");
    return rank && problem ? { rank, problem } : undefined;
  });
  const [puzzle, setPuzzle] = useState<Puzzle | "notFound" | "failed" | null>(
    () =>
      exam
        ? {
            id: "",
            title: t("dojo.exam.title", {
              rank: t(`ranks.names.${exam.rank}`),
            }),
            fen: exam.problem.fen,
            description: null,
            solutions: exam.problem.solutions,
          }
        : null,
  );

  useLayoutEffect(() => {
    navigation.setOptions({ headerLeft: () => <SessionCloseButton /> });
  }, [navigation]);

  useEffect(() => {
    if (exam) return;
    let cancelled = false;
    void fetchPuzzle(id ?? "").then((result) => {
      if (!cancelled) setPuzzle(result);
    });
    return () => {
      cancelled = true;
    };
  }, [id, exam]);

  if (puzzle === null || typeof puzzle === "string") {
    return (
      <Screen edges={["bottom"]}>
        <View style={styles.center}>
          {puzzle === null ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : (
            <Text style={{ color: colors.foreground }}>
              {t("puzzle.loadFailed")}
            </Text>
          )}
        </View>
      </Screen>
    );
  }
  return <PuzzleSolver puzzle={puzzle} exam={exam?.rank} />;
}

function PuzzleSolver({
  puzzle,
  exam,
}: {
  puzzle: Puzzle;
  /** The rank whose exam this puzzle is, for an exam run. */
  exam?: string;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const parsed = useMemo(
    () => parseSolutionLines(puzzle.solutions),
    [puzzle.solutions],
  );
  const playerIsBlack = isBlackToMoveFromFen(puzzle.fen);
  const [session, setSession] = useState<SessionState>({
    currentFen: puzzle.fen,
    playerMoves: [],
    lockedSolutionIndex: null,
    attempts: [],
    lastOpponentMove: null,
  });
  const [lastMove, setLastMove] = useState<MoveSquares | null>(null);
  const [solved, setSolved] = useState(false);
  // The opponent's last reply, kept here rather than read from
  // `session.lastOpponentMove`, which the solving move (with no reply after
  // it) sets back to null: the strip should still show the reply the player
  // answered. `count` rises with every reply, even one whose SAN repeats
  // the last, so the strip can tell a new reply from a re-render.
  const [lastReply, setLastReply] = useState<{
    san: string;
    count: number;
  } | null>(null);
  // The snackbar's subject while it is up: the last wrong move, or the move
  // the last hint played. `count` keys the snackbar, so a second one — even
  // for the same move — is a new one with its own full timeout rather than
  // the tail of the first. `typed` says whether a wrong move came from the
  // dock's field, the only place "Edit" can empty: a board move left the
  // field as it was, and a spoken one sent at once never filled it.
  const [notice, setNotice] = useState<{
    kind: "wrong" | "hint";
    san: string;
    count: number;
    typed: boolean;
  } | null>(null);
  // The player's last move the puzzle took, with the number of the player's
  // moves made once it was (`ply`). The dock reads "You played …" only of
  // the move at `ply - 1` the player entered themselves, so a hint, which
  // advances `ply` without setting this, leaves it pointing at an older ply
  // and nothing is said of the hinted move.
  const [ownMove, setOwnMove] = useState<{ ply: number; san: string } | null>(
    null,
  );
  // Whether the "Show answer" confirmation is up: the dock closes the
  // microphone meanwhile. State, not a ref, since the dock reads it while
  // rendering.
  const [showAnswerPromptOpen, setShowAnswerPromptOpen] = useState(false);
  const [peekCount, setPeekCount] = useState(0);
  const [revealed, setRevealed] = useState(false);
  // Null until the player flips: the side to move's, as on the detail page.
  const [flippedByPlayer, setFlippedByPlayer] = useState<boolean | null>(null);
  const flipped = flippedByPlayer ?? playerIsBlack;
  // While a piece is held on the board, the screen must not scroll under
  // the finger.
  const [pieceHeld, setPieceHeld] = useState(false);
  const finished = useRef(false);
  // The header is set up before the handlers below exist, so its buttons
  // call the latest ones through these refs rather than stale copies of the
  // session.
  const hintRef = useRef(() => {});
  const showAnswerRef = useRef(() => {});
  const stuck =
    countCurrentStepMistakes(session.attempts) >= DONT_KNOW_EMPHASIS_THRESHOLD;

  const total =
    session.lockedSolutionIndex === null
      ? null
      : (parsed[session.lockedSolutionIndex]?.playerSlots.length ?? null);
  useLayoutEffect(() => {
    navigation.setOptions({
      title: puzzle.title,
      // Replaces the loading screen's plain ×: once a move is made the
      // close asks, as a timed session's does.
      headerLeft: () => (
        <SessionCloseButton
          confirm={puzzleCloseNeedsConfirm(session.playerMoves)}
        />
      ),
      // As on a puzzle's detail page: a covered board has no side to face,
      // so the flip comes only with the opened one. It leads, so the bulb
      // and the flag after it do not move under a thumb when the board is
      // opened or covered.
      headerRight: () => (
        <View style={styles.headerButtons}>
          {revealed ? (
            <HeaderIconButton
              icon="swap-vertical"
              accessibilityLabel={t("puzzle.session.flipBoard")}
              onPress={() => setFlippedByPlayer(!flipped)}
              testID="puzzle-flip-board"
            />
          ) : null}
          {exam ? null : (
            <>
              <DontKnowButton
                label={t("puzzle.session.hint")}
                emphasized={stuck}
                onPress={() => hintRef.current()}
                testID="puzzle-hint"
              />
              <HeaderIconButton
                icon="flag-outline"
                accessibilityLabel={t("puzzle.session.showAnswer")}
                onPress={() => showAnswerRef.current()}
                testID="puzzle-show-answer"
              />
            </>
          )}
        </View>
      ),
    });
  }, [
    navigation,
    puzzle.title,
    revealed,
    flipped,
    t,
    exam,
    stuck,
    session.playerMoves,
  ]);

  const insets = useSafeAreaInsets();
  // The column runs to the bottom edge and pads the home indicator itself.
  const paddingBottom = Math.max(insets.bottom, CONTENT_PADDING_BOTTOM);

  const goToResult = (
    status: "solved" | "revealed",
    attempts: SessionState["attempts"],
    lineIndex: number,
    playerMoves: readonly string[],
  ) => {
    if (finished.current) return;
    finished.current = true;
    router.replace({
      pathname: "/practice/puzzle/result",
      params: {
        id: puzzle.id,
        title: puzzle.title,
        fen: puzzle.fen,
        status,
        attempts: JSON.stringify(attempts),
        solution: JSON.stringify(puzzle.solutions[lineIndex] ?? []),
        peekCount: String(peekCount),
        playerMoveCount: String(parsed[lineIndex]?.playerSlots.length ?? 0),
        // An exam run's answer: the player's own moves, in SAN.
        ...(exam ? { exam, moves: JSON.stringify(playerMoves) } : {}),
      },
    });
  };

  /**
   * Grades a move, from the dock's field (`typed`), the voice panel or the
   * board, and returns whether the puzzle took it. A legal but wrong move
   * is refused (false) and the position stays: the dock keeps a typed one
   * in the field and listens again after a spoken one.
   */
  const handleSubmit = (san: string, typed: boolean): boolean => {
    if (solved) return false;
    const outcome = evaluatePuzzleSubmit(
      session,
      san,
      parsed,
      puzzle.solutions,
    );
    answerHaptics(outcome.kind === "accepted");
    if (outcome.kind !== "accepted") {
      setSession(outcome.nextSession);
      setNotice((prev) => ({
        kind: "wrong",
        san,
        count: (prev?.count ?? 0) + 1,
        typed,
      }));
      return false;
    }
    // A right move makes the last wrong one, or the last hint, old news.
    setNotice(null);
    const { playerMoves } = outcome.nextSession;
    setOwnMove({
      ply: playerMoves.length,
      san: playerMoves.at(-1) ?? san,
    });
    applyAcceptedMove(outcome);
    return true;
  };
  // The dock is handed callbacks that keep their identity across renders,
  // as the AI game's are; they call the latest `handleSubmit` through this
  // ref rather than a stale copy of the session.
  const submitRef = useRef(handleSubmit);
  submitRef.current = handleSubmit;
  const submitFromDock = useCallback(
    (san: string, source: MoveInputSource): boolean =>
      submitRef.current(san, source === "typed"),
    [],
  );
  // A key that changes the typed move, or a heard move put in the field,
  // takes the snackbar away: its "Edit" would wipe that move.
  const dropNotice = useCallback(() => setNotice(null), []);
  const ply = session.playerMoves.length;
  const input = useMoveInput({
    fen: session.currentFen,
    enabled: !solved,
    suspended: showAnswerPromptOpen,
    onSubmit: submitFromDock,
    onEdit: dropNotice,
    ply,
    ownMove: ownMove?.ply === ply ? ownMove.san : null,
    opponentMoveSignal: lastReply?.count ?? 0,
    opponentMove: lastReply?.san ?? null,
  });

  /**
   * Plays the line's next move for the player (a one-move hint) and names
   * it in the snackbar; the player goes on from the move after it.
   */
  hintRef.current = () => {
    if (solved) return;
    const outcome = evaluatePuzzleHint(session, parsed, puzzle.solutions);
    if (!outcome) return;
    // A move typed for the position the hint just left would not fit the
    // next one.
    input.clear();
    const san = outcome.nextSession.playerMoves.at(-1) ?? "";
    setNotice((prev) => ({
      kind: "hint",
      san,
      count: (prev?.count ?? 0) + 1,
      typed: false,
    }));
    applyAcceptedMove(outcome);
  };

  /** Gives up, once the player confirms, and goes to the whole solution. */
  showAnswerRef.current = () => {
    if (solved) return;
    // Every way the dialog closes marks it closed again: either button, and
    // `onDismiss`, which fires only for a dialog Android lets a tap outside
    // or the back button close (this one is not cancelable, as before the
    // dock; the handler is there so the microphone cannot stay closed if
    // that changes).
    setShowAnswerPromptOpen(true);
    const closed = () => setShowAnswerPromptOpen(false);
    Alert.alert(
      t("puzzle.session.showAnswerConfirmTitle"),
      t("puzzle.session.showAnswerConfirmMessage"),
      [
        { text: t("common.cancel"), style: "cancel", onPress: closed },
        {
          text: t("puzzle.session.showAnswer"),
          onPress: () => {
            closed();
            goToResult(
              "revealed",
              session.attempts,
              session.lockedSolutionIndex ?? 0,
              session.playerMoves,
            );
          },
        },
      ],
      { onDismiss: closed },
    );
  };

  /** Applies an accepted move, entered or hinted, to the session and board. */
  const applyAcceptedMove = (outcome: AcceptedPuzzleOutcome): void => {
    setSession(outcome.nextSession);
    setLastMove(outcome.opponentReply ?? outcome.playerMove);
    const reply = outcome.opponentReply;
    if (reply) {
      setLastReply((prev) => ({
        san: reply.san,
        count: (prev?.count ?? 0) + 1,
      }));
    }
    if (!outcome.solve) return;
    setSolved(true);
    const { attempts, lockedSolutionIndex, playerMoves } = outcome.nextSession;
    setTimeout(
      () =>
        goToResult("solved", attempts, lockedSolutionIndex ?? 0, playerMoves),
      SOLVED_PAUSE_MS,
    );
  };

  return (
    // The scrolling column pads the home indicator itself.
    <SessionScreen edges={[]}>
      <View style={styles.body}>
        <SessionPanes
          scroll={{
            style: styles.body,
            showsVerticalScrollIndicator: false,
            keyboardShouldPersistTaps: "handled",
            scrollEnabled: !pieceHeld,
            // The move field takes the system keyboard too: this lifts the
            // dock's footer above it on iOS (Android resizes the window).
            automaticallyAdjustKeyboardInsets: true,
          }}
          style={[styles.content, { paddingBottom }]}
          boardStyle={styles.board}
          lead={
            <View style={styles.lead}>
              <OpponentReplyStrip
                opponentColor={playerIsBlack ? "w" : "b"}
                move={lastReply?.san ?? null}
                replyCount={lastReply?.count ?? 0}
                done={session.playerMoves.length}
                total={total}
              />
            </View>
          }
          board={
            <PuzzleBoard
              fen={session.currentFen}
              piecesFen={puzzle.fen}
              flipped={flipped}
              movableColor={playerIsBlack ? "black" : "white"}
              lastMove={lastMove}
              revealed={revealed}
              onReveal={() => {
                setRevealed(true);
                setPeekCount((n) => n + 1);
              }}
              onMove={solved ? undefined : (san) => handleSubmit(san, false)}
              onHide={() => setRevealed(false)}
              onDragActiveChange={setPieceHeld}
              solved={solved}
            />
          }
          // Over the scrolling column's bottom edge, so a named move is
          // read without scrolling to it; beside the board it is under the
          // dock, where the move was entered.
          footer={
            notice && (
              <Snackbar
                key={notice.count}
                message={
                  notice.kind === "hint"
                    ? t("puzzle.session.hintPlayed", { move: notice.san })
                    : t("puzzle.session.incorrectMove", { move: notice.san })
                }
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
    </SessionScreen>
  );
}

const CONTENT_PADDING_TOP = spacing.sm;
const CONTENT_PADDING_BOTTOM = spacing.md;
const CONTENT_GAP = spacing.sm;

const styles = StyleSheet.create({
  headerButtons: {
    flexDirection: "row",
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    flex: 1,
  },
  // The AI game's spacing: the board and the dock fit one phone screen.
  content: {
    paddingTop: CONTENT_PADDING_TOP,
    paddingBottom: CONTENT_PADDING_BOTTOM,
  },
  lead: {
    paddingHorizontal: spacing.lg,
  },
  // The narrow `boardSideInset` margin, as the AI game's board. Raised as
  // the AI game's is, for the hide badge that hangs over the gap to the
  // dock.
  board: {
    marginHorizontal: boardSideInset,
    marginTop: CONTENT_GAP,
    zIndex: 1,
  },
  controls: {
    paddingHorizontal: spacing.lg,
    marginTop: CONTENT_GAP,
  },
});
