import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";
import {
  evaluatePuzzleHint,
  evaluatePuzzleSubmit,
  parseSolutionLines,
  type AcceptedPuzzleOutcome,
  type MoveSquares,
  type SessionState,
} from "@blindfold-chess/features/puzzle";

import { BottomBar, Button, Screen, Snackbar } from "../../../../components";
import {
  ButtonInput,
  type ButtonInputHandle,
} from "../../../../features/ai-game/components";
import { useChessBoardSize } from "../../../../features/ai-game/components/ChessBoard";
import {
  examProblemOf,
  examRankOf,
} from "@blindfold-chess/features/dojo-journey";
import { OpponentReplyStrip } from "../../../../features/puzzle/components/OpponentReplyStrip";
import { PuzzleBoard } from "../../../../features/puzzle/components/PuzzleBoard";
import { puzzleCloseNeedsConfirm } from "../../../../features/puzzle/close-needs-confirm";
import { usePuzzleHelp } from "../../../../features/puzzle/use-puzzle-help";
import { HelpHeaderButton } from "../../../../features/help/ScreenHelp";
import {
  fetchPuzzle,
  type Puzzle,
} from "../../../../features/puzzle/puzzles-api";
import {
  fitBoard,
  type MeasuredHeights,
} from "../../../../features/recall/lib/fit-board";
import { answerHaptics } from "../../../../lib/haptics";
import { HeaderIconButton } from "../../../../navigation/HeaderIconButton";
import { SessionCloseButton } from "../../../../navigation/SessionCloseButton";
import { boardBleed, spacing, useTheme } from "../../../../theme";

/** How long "Correct! 🎉" stays up before the result replaces the session. */
const SOLVED_PAUSE_MS = 900;

/**
 * Solving one puzzle (the web's `/practice/puzzle/[id]/session`), laid out
 * as an AI game and recall are so the three read as one screen: a row for
 * the opponent's reply and the progress (`OpponentReplyStrip`), the board
 * in its place whether or not it is looked at (`PuzzleBoard`), the SAN
 * keypad, and "Hint" and "Show answer" side by side in the footer. The
 * header carries the puzzle's title.
 *
 * The two are the ways out of a stuck position. "Hint" plays only the next
 * move of the line and the opponent's reply (`evaluatePuzzleHint`), then
 * leaves the move after it to the player, so a player who misses one move
 * does not have to give up the whole puzzle; the snackbar names the move it
 * played, since the board may be covered and the strip shows only the
 * reply. A move a hint played earns no EXP (the result screen sends only
 * the moves the player found) and shows in the attempt history as an
 * answer shown. "Show answer" gives up and goes to the result, which
 * replays the whole solution.
 *
 * The covered board is the puzzle as text, the side to move and both
 * sides' pieces: a player solving blind reads it there, and only its
 * "Show Board" button opens the board, which counts as a peek. The opened
 * board is played on too (a tap then the destination, or a drag), graded
 * like a move entered on the keypad, as on the web. A right move leaves it
 * open, as on the web and unlike an AI game: peeks count against the run's
 * EXP together with the wrong moves, so closing it after every move would
 * charge a player solving on the board one peek per move of the line where
 * the web charges one. As in an AI game and on the detail page, the eye
 * badge on the opened board's corner covers it again for a player who
 * looked once and wants to go on blind, and the header holds the flip
 * while it is open.
 *
 * The board is an AI game's size (`useChessBoardSize`), so the three
 * screens' boards match. The footer stays pinned while
 * that board, the keypad and the footer fit the screen together
 * (`fitBoard`, recall's, measures it); on a phone too short for that it
 * moves under the keypad and the column scrolls, as an AI game's does.
 * There is no result line between the board and the keypad as recall has.
 * A wrong move is named in a snackbar ("Rxb2+ is incorrect. Try again."), which tells a
 * misread line from a slipped drag; a typed move stays in the keypad, and
 * the snackbar's "Edit" empties it for the next try; the first key typed
 * takes the snackbar away, since "Edit" would then wipe that key. The
 * solving move is answered over the board itself ("Correct! 🎉").
 *
 * Grading is the web's (`evaluatePuzzleSubmit`): any of the puzzle's
 * alternative lines is accepted until the first right move picks one. The
 * × closes without asking until the player has made a move, then asks as a
 * timed session's does (the web page can be left at any time, but an alert
 * for a board nobody has touched would ask about nothing).
 *
 * A dojo exam run (`exam` param, from `dojo/exams/[rank]`) solves the
 * exam's puzzle instead of fetching one, offers neither "Hint" nor "Show
 * answer" (the exam is to find it) and so has no footer, and hands the
 * player's own moves to the result screen, which sends them for grading.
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
  // keypad, the only place "Edit" can empty: a board move left the field
  // as it was.
  const [notice, setNotice] = useState<{
    kind: "wrong" | "hint";
    san: string;
    count: number;
    typed: boolean;
  } | null>(null);
  const inputRef = useRef<ButtonInputHandle>(null);
  const [peekCount, setPeekCount] = useState(0);
  const [revealed, setRevealed] = useState(false);
  // Null until the player flips: the side to move's, as on the detail page.
  const [flippedByPlayer, setFlippedByPlayer] = useState<boolean | null>(null);
  const flipped = flippedByPlayer ?? playerIsBlack;
  // While a piece is held on the board, the screen must not scroll under
  // the finger.
  const [pieceHeld, setPieceHeld] = useState(false);
  const finished = useRef(false);
  const help = usePuzzleHelp();
  const openHelp = help.open;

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
      // so the flip comes only with the opened one, before the help, which
      // stays last so it does not move.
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
          <HelpHeaderButton onPress={openHelp} />
        </View>
      ),
    });
  }, [
    navigation,
    puzzle.title,
    revealed,
    flipped,
    t,
    openHelp,
    session.playerMoves,
  ]);

  const [heights, setHeights] = useState<MeasuredHeights>({});
  const measure = (part: keyof MeasuredHeights) => (e: LayoutChangeEvent) => {
    const height = e.nativeEvent.layout.height;
    setHeights((h) => (h[part] === height ? h : { ...h, [part]: height }));
  };
  const insets = useSafeAreaInsets();
  // Without a pinned footer the column runs to the bottom edge and pads the
  // home indicator itself.
  const unpinnedPaddingBottom = Math.max(insets.bottom, CONTENT_PADDING_BOTTOM);
  const unpinnedExtra = unpinnedPaddingBottom - CONTENT_PADDING_BOTTOM;
  // An exam run has no "Hint" or "Show answer", so no footer is ever measured: it is
  // given as 0, and the column's own bottom padding counted from the start.
  const hasFooter = !exam;
  const fit = fitBoard(
    { ...heights, feedback: 0, ...(hasFooter ? null : { footer: 0 }) },
    FIXED_HEIGHT + (hasFooter ? 0 : unpinnedExtra),
    hasFooter ? unpinnedExtra : 0,
  );
  // The board is an AI game's size, never shrunk to the height: the footer
  // stays pinned only while the board, the keypad and the footer all fit,
  // and otherwise follows the keypad in the scrolling column.
  const boardSize = useChessBoardSize();
  const pinFooter =
    hasFooter &&
    (fit.boardMaxSize === undefined ||
      (fit.pinFooter && fit.boardMaxSize >= boardSize));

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

  /** Grades a move, from the keypad (`typed`) or the board. */
  const handleSubmit = (san: string, typed: boolean): void => {
    if (solved) return;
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
      return;
    }
    // A right move makes the last wrong one, or the last hint, old news.
    setNotice(null);
    applyAcceptedMove(outcome);
  };

  /**
   * Plays the line's next move for the player (a one-move hint) and names
   * it in the snackbar; the player goes on from the move after it.
   */
  const handleHint = (): void => {
    if (solved) return;
    const outcome = evaluatePuzzleHint(session, parsed, puzzle.solutions);
    if (!outcome) return;
    // A move typed for the position the hint just left would not fit the
    // next one.
    inputRef.current?.clear();
    const san = outcome.nextSession.playerMoves.at(-1) ?? "";
    setNotice((prev) => ({
      kind: "hint",
      san,
      count: (prev?.count ?? 0) + 1,
      typed: false,
    }));
    applyAcceptedMove(outcome);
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

  // Kept after the solve, turned off, so the footer does not go away and
  // move the board in the moment before the result. Equal widths, as
  // `ModeButtonRow`'s; neither is filled, since neither is the way forward.
  const footerActions = (
    <View style={styles.footerActions}>
      <Button
        title={t("puzzle.session.hint")}
        icon="bulb-outline"
        variant="secondary"
        size="lg"
        style={styles.footerAction}
        disabled={solved}
        testID="puzzle-hint"
        onPress={handleHint}
      />
      <Button
        title={t("puzzle.session.showAnswer")}
        variant="secondary"
        size="lg"
        style={styles.footerAction}
        disabled={solved}
        testID="puzzle-show-answer"
        onPress={() =>
          goToResult(
            "revealed",
            session.attempts,
            session.lockedSolutionIndex ?? 0,
            session.playerMoves,
          )
        }
      />
    </View>
  );

  return (
    // The footer pads the home indicator itself (`BottomBar`); without
    // it, the scrolling content does.
    <Screen edges={[]}>
      <View style={styles.body} onLayout={measure("screen")}>
        <View style={styles.body}>
          <ScrollView
            style={styles.body}
            contentContainerStyle={[
              styles.content,
              !pinFooter && { paddingBottom: unpinnedPaddingBottom },
            ]}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
            scrollEnabled={!pieceHeld}
          >
            <View style={styles.strip} onLayout={measure("progress")}>
              <OpponentReplyStrip
                opponentColor={playerIsBlack ? "w" : "b"}
                move={lastReply?.san ?? null}
                replyCount={lastReply?.count ?? 0}
                done={session.playerMoves.length}
                total={total}
              />
            </View>

            <View style={styles.board}>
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
            </View>

            <View onLayout={measure("keypad")}>
              <ButtonInput
                ref={inputRef}
                fen={session.currentFen}
                onSubmit={(san) => handleSubmit(san, true)}
                onEdit={() => setNotice(null)}
                disabled={solved}
              />
            </View>
            {hasFooter && !pinFooter && (
              <View style={styles.inlineFooter}>{footerActions}</View>
            )}
          </ScrollView>
          {/* Over the scrolling column and above the footer, so "Hint"
              and "Show answer" stay in reach while a move is named. */}
          {notice && (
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

        {pinFooter && (
          <View onLayout={measure("footer")}>
            <BottomBar>{footerActions}</BottomBar>
          </View>
        )}
      </View>
      {help.sheet}
    </Screen>
  );
}

const CONTENT_PADDING_TOP = spacing.sm;
const CONTENT_PADDING_BOTTOM = spacing.md;
const CONTENT_GAP = spacing.sm;

/** The column's unmeasured height: its padding and two gaps. */
const FIXED_HEIGHT =
  CONTENT_PADDING_TOP + CONTENT_PADDING_BOTTOM + CONTENT_GAP * 2;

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
  // The AI game's spacing: the board and the keypad fit one phone screen.
  content: {
    paddingHorizontal: spacing.lg,
    paddingTop: CONTENT_PADDING_TOP,
    paddingBottom: CONTENT_PADDING_BOTTOM,
    gap: CONTENT_GAP,
  },
  inlineFooter: {
    marginTop: spacing.md,
  },
  footerActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  footerAction: {
    flex: 1,
  },
  // As wide as the board under it: a bordered card directly above the
  // board reads as misaligned when its edges stop 8pt short of the
  // board's. The keypad keeps the column's margin; a gap and a row of
  // keys do not draw an edge to line up with.
  strip: {
    marginHorizontal: boardBleed,
  },
  // Out of the column's margins to `boardSideInset`, as the AI game's
  // board. Raised as the AI game's is, for the hide badge that hangs over
  // the gap to the keypad.
  board: {
    marginHorizontal: boardBleed,
    zIndex: 1,
  },
});
