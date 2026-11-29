import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";
import {
  evaluatePuzzleSubmit,
  parseSolutionLines,
  type MoveSquares,
  type SessionState,
} from "@blindfold-chess/features/puzzle";

import { Button, Screen, Snackbar } from "../../../../components";
import {
  ButtonInput,
  type ButtonInputHandle,
} from "../../../../features/ai-game/components";
import {
  examProblemOf,
  examRankOf,
} from "@blindfold-chess/features/dojo-journey";
import { BoardAccordion } from "../../../../features/puzzle/components/BoardAccordion";
import { OpponentReplyStrip } from "../../../../features/puzzle/components/OpponentReplyStrip";
import { PiecesInfo } from "../../../../features/puzzle/components/PiecesInfo";
import {
  fetchPuzzle,
  type Puzzle,
} from "../../../../features/puzzle/puzzles-api";
import { answerHaptics } from "../../../../lib/answer-haptics";
import { SessionCloseButton } from "../../../../navigation/SessionCloseButton";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../../theme";

/** How long "Correct! 🎉" stays up before the result replaces the session. */
const SOLVED_PAUSE_MS = 900;

/**
 * Solving one puzzle (the web's `/practice/puzzle/[id]/session`), stacked
 * as the web's panel is: the pieces as text, the board behind "Show Board"
 * (each opening counts as a peek), the SAN keypad, then "Show answer". The
 * opened board is played on too (a tap then the destination, or a drag),
 * graded like a move entered on the keypad, as on the web. The
 * header carries the puzzle's title. The opponent's reply and the progress
 * ("● Nh2", "Move 1 of 3"), which the web shows as the page title, sit in
 * `OpponentReplyStrip` right above the keypad instead: the header's
 * centred title is cut short there, and it is out of sight of a player
 * typing without the board. A wrong move is named in a snackbar
 * ("Rxb2+ is incorrect. Try again."): under the keypad it would sit below
 * the opened board, out of sight, while the board is where the player is
 * looking. Naming the move tells a misread line from a slipped drag. A
 * typed move stays in the keypad, and the snackbar's "Edit" empties it for
 * the next try; the first key typed takes the snackbar away, since "Edit"
 * would then wipe that key.
 *
 * Grading is the web's (`evaluatePuzzleSubmit`): any of the puzzle's
 * alternative lines is accepted until the first right move picks one. The
 * session closes without asking, as the web page can be left at any time.
 *
 * A dojo exam run (`exam` param, from `dojo/exams/[rank]`) solves the
 * exam's puzzle instead of fetching one, offers no "Show answer" (the exam
 * is to find it), and hands the player's own moves to the result screen,
 * which sends them for grading.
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
  const { colors, feedbackColors } = useTheme();
  const { width } = useWindowDimensions();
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
  // The last wrong move, while its snackbar is up. `count` keys the
  // snackbar, so a second wrong move — even the same one — is a new one
  // with its own full timeout rather than the tail of the first. `typed`
  // says whether it came from the keypad, the only place "Edit" can empty:
  // a board move left the field as it was.
  const [wrongMove, setWrongMove] = useState<{
    san: string;
    count: number;
    typed: boolean;
  } | null>(null);
  const inputRef = useRef<ButtonInputHandle>(null);
  const [peekCount, setPeekCount] = useState(0);
  // While a piece is held on the board, the screen must not scroll under
  // the finger.
  const [pieceHeld, setPieceHeld] = useState(false);
  const finished = useRef(false);

  const total =
    session.lockedSolutionIndex === null
      ? null
      : (parsed[session.lockedSolutionIndex]?.playerSlots.length ?? null);
  useLayoutEffect(() => {
    navigation.setOptions({ title: puzzle.title });
  }, [navigation, puzzle.title]);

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
    setSession(outcome.nextSession);
    answerHaptics(outcome.kind === "accepted");
    if (outcome.kind !== "accepted") {
      setWrongMove((prev) => ({
        san,
        count: (prev?.count ?? 0) + 1,
        typed,
      }));
      return;
    }
    // A right move makes the last wrong one old news.
    setWrongMove(null);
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
    <Screen edges={["bottom"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        scrollEnabled={!pieceHeld}
      >
        <View style={[styles.panel, { borderColor: colors.border }]}>
          <PiecesInfo fen={puzzle.fen} />

          <BoardAccordion
            fen={session.currentFen}
            flipped={playerIsBlack}
            lastMove={lastMove}
            onOpen={() => setPeekCount((n) => n + 1)}
            onMove={solved ? undefined : (san) => handleSubmit(san, false)}
            onDragActiveChange={setPieceHeld}
            maxSize={width - PANEL_INSET - 2}
            testID="puzzle-show-board"
          />

          <View style={styles.input}>
            <OpponentReplyStrip
              opponentColor={playerIsBlack ? "w" : "b"}
              move={lastReply?.san ?? null}
              replyCount={lastReply?.count ?? 0}
              done={session.playerMoves.length}
              total={total}
            />
            <ButtonInput
              ref={inputRef}
              fen={session.currentFen}
              onSubmit={(san) => handleSubmit(san, true)}
              onEdit={() => setWrongMove(null)}
              disabled={solved}
            />
            {solved && (
              <Text
                accessibilityLiveRegion="polite"
                testID="puzzle-feedback"
                style={[styles.feedback, { color: feedbackColors.success }]}
              >
                {t("puzzle.session.correct")}
              </Text>
            )}
          </View>

          {!solved && !exam && (
            <Button
              title={t("puzzle.session.showAnswer")}
              variant="secondary"
              size="lg"
              fullWidth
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
          )}
        </View>
      </ScrollView>
      {wrongMove && (
        <Snackbar
          key={wrongMove.count}
          message={t("puzzle.session.incorrectMove", { move: wrongMove.san })}
          actionLabel={
            wrongMove.typed ? t("buttonInput.action.restore") : undefined
          }
          onAction={() => inputRef.current?.clear()}
          // Only its own: one still fading out as the next wrong move
          // comes in must not take the new snackbar with it.
          onDismiss={() => {
            const { count } = wrongMove;
            setWrongMove((prev) => (prev?.count === count ? null : prev));
          }}
        />
      )}
    </Screen>
  );
}

/** The page's and the panel's padding on both sides, and the panel's border. */
const PANEL_INSET = spacing.md * 4 + 2;

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  content: {
    padding: spacing.md,
  },
  // The web's `PagePanel` with `space-y-4` between its parts.
  panel: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
    gap: spacing.md,
  },
  input: {
    gap: spacing.sm,
  },
  feedback: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    textAlign: "center",
  },
});
