import { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import {
  useLocalSearchParams,
  useNavigation,
  useRouter,
  type Href,
} from "expo-router";
import { useTranslation } from "react-i18next";
import {
  fullmoveNumberFromFen,
  isBlackToMoveFromFen,
} from "@blindfold-chess/features/chess-core";
import {
  buildCells,
  buildRows,
  computeAttemptStatus,
  countHintedMoves,
  groupAttemptsByPlayerStep,
} from "@blindfold-chess/features/puzzle";
import type {
  Attempt,
  PuzzleSolutionMove,
} from "@blindfold-chess/features/puzzle";

import {
  BottomBar,
  ExamResultFooterButton,
  ListSection,
  ModeButtonRow,
  Screen,
} from "../../../../components";
import { useAuth } from "../../../../auth/use-auth";
import { SignInRow } from "../../../../features/account/SignInRow";
import { ExamVerdictCard } from "../../../../features/dojo/ExamVerdictCard";
import { ResultLikeButton } from "../../../../features/likes/LikeButton";
import {
  examProblemOf,
  examRankOf,
} from "@blindfold-chess/features/dojo-journey";
import {
  AttemptHistoryPanel,
  AttemptStatusBadge,
} from "../../../../features/puzzle/components/AttemptHistoryPanel";
import { SolutionReplay } from "../../../../features/puzzle/components/SolutionReplay";
import { savePuzzleResult } from "../../../../features/puzzle/puzzles-api";
import { useContentWidth } from "../../../../layout";
import { routeNameBelow } from "../../../../navigation/route-below";
import { useCloseSession } from "../../../../navigation/use-close-session";
import { fontSize, fontWeight, spacing, useTheme } from "../../../../theme";

function parseJson<T>(value: string | undefined, fallback: T): T {
  try {
    return value ? (JSON.parse(value) as T) : fallback;
  } catch {
    return fallback;
  }
}

/**
 * A puzzle's result (the web's `/practice/puzzle/[id]/result`): the
 * solution replayed on the board, then — when the player tried anything —
 * the attempt history with the solved / partly solved / revealed badge,
 * and the board peek count. A signed-in player's solved puzzle is sent once
 * for free-play EXP, counting only the moves the player found (a move a
 * hint played shows in the history as an answer shown), without a notice
 * on the screen: "your result was
 * recorded" read as a history entry rather than EXP, and sat apart from the
 * rest of the screen. A signed-out player gets the sign-in row instead (the
 * web's sign-up banner). Last comes the web's
 * "Like this puzzle", right above the footer; signed out, it opens the
 * sign-in prompt. "Try Again" goes back to the puzzle's page, as on the
 * web; "Back to Puzzles" to the list. The two sit side by side in
 * `ModeButtonRow`, as on every practice result. The author is on the
 * puzzle's page, with Report and Block beside the name, and is not repeated
 * here; the web's next puzzles and Lichess analysis are not ported.
 *
 * A dojo exam run (`exam` param) leads with the verdict on the player's
 * moves (`ExamVerdictCard`), earns no free-play EXP (the exam records its
 * own pass), and has one way out: Try Again back to the problem's page, or
 * once the answer has passed, back to the exam's list
 * (`ExamResultFooterButton`).
 */
export default function PuzzleResult() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const width = useContentWidth();
  const auth = useAuth();
  const params = useLocalSearchParams<{
    id: string;
    title: string;
    fen: string;
    status: string;
    attempts: string;
    solution: string;
    peekCount: string;
    playerMoveCount: string;
    exam?: string;
    moves?: string;
  }>();
  const exam = examRankOf(params.exam);
  const examProblem = examProblemOf(params.exam, "puzzle");
  const examMoves = useMemo(
    () =>
      parseJson<unknown[]>(params.moves, []).filter(
        (move): move is string => typeof move === "string",
      ),
    [params.moves],
  );
  const navigation = useNavigation();
  const [examPassed, setExamPassed] = useState(false);
  const { close, closeToMenu } = useCloseSession(
    exam ? (`/dojo/exams/${exam}` as Href) : "/practice/puzzle",
  );
  const attempts = useMemo(
    () => parseJson<Attempt[]>(params.attempts, []),
    [params.attempts],
  );
  const solution = useMemo(
    () => parseJson<PuzzleSolutionMove[]>(params.solution, []),
    [params.solution],
  );
  const fen = params.fen ?? "";
  const solved = params.status === "solved";
  const peekCount = Number(params.peekCount) || 0;
  const sent = useRef(false);

  useEffect(() => {
    if (exam || !solved || sent.current || auth.status !== "signedIn") return;
    sent.current = true;
    // Only the moves the player found earn EXP, not those a hint played.
    void savePuzzleResult({
      playerMoveCount:
        (Number(params.playerMoveCount) || 0) - countHintedMoves(attempts),
      incorrectAttempts: attempts.filter((a) => !a.isCorrect).length,
      peekCount,
    });
  }, [exam, solved, auth.status, params.playerMoveCount, attempts, peekCount]);

  const history = useMemo(() => {
    if (!fen || attempts.length === 0) return null;
    const sans = solution.map((m) => m.san);
    const cells = buildCells(
      sans,
      groupAttemptsByPlayerStep(attempts),
      solution.map((m) => m.note),
    );
    return {
      rows: buildRows(
        cells,
        isBlackToMoveFromFen(fen) ? "b" : "w",
        fullmoveNumberFromFen(fen),
      ),
      status: computeAttemptStatus(attempts, sans),
    };
  }, [fen, attempts, solution]);

  const backToList = () => {
    const below = navigation.getParent()?.getState();
    if (below?.routes.some((route) => route.name === "practice/puzzle/index")) {
      // Opened from the list (list → puzzle → this modal): pop back to it.
      router.dismissTo("/practice/puzzle");
    } else if (routeNameBelow(below) === "practice/puzzle/[id]") {
      // Opened from a puzzle reached without the list (a puzzle on the
      // home timeline): close onto that puzzle and put the list in its place, so
      // back from the list does not show the puzzle just solved again.
      // `dismissTo` would instead replace this modal with the list and
      // leave the puzzle underneath it.
      close();
      router.replace("/practice/puzzle");
    } else {
      close();
    }
  };

  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={styles.content}>
        {exam && examProblem && (
          <ExamVerdictCard
            exam={exam}
            kind="puzzle"
            problem={examProblem}
            answer={{ moves: examMoves }}
            onPassedChange={setExamPassed}
          />
        )}
        {fen ? (
          <ListSection title={t("puzzle.result.replaySection")}>
            <View style={styles.replay}>
              <SolutionReplay
                fen={fen}
                solution={solution}
                showMoveList={attempts.length === 0}
                maxSize={width - REPLAY_INSET}
              />
            </View>
          </ListSection>
        ) : null}

        {history && (
          <View style={styles.history}>
            <Text
              style={[styles.sectionTitle, { color: colors.mutedForeground }]}
            >
              {t("puzzle.result.historySection")}
            </Text>
            <AttemptHistoryPanel rows={history.rows} />
            <AttemptStatusBadge status={history.status} />
          </View>
        )}

        {peekCount > 0 && (
          <View style={styles.peeks}>
            <Ionicons name="eye" size={16} color={colors.mutedForeground} />
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>
              {t("puzzle.result.peekCount", { count: peekCount })}
            </Text>
          </View>
        )}

        {!exam && auth.status === "signedOut" && (
          <SignInRow
            ionicon="extension-puzzle"
            benefit={t("puzzle.signInBenefit")}
            testID="puzzle-sign-in"
          />
        )}

        {!exam && params.id ? (
          <ResultLikeButton
            target={{ kind: "puzzle", id: params.id }}
            label={t("puzzle.result.likeCta")}
            likedLabel={t("puzzle.result.likedCta")}
            testID="puzzle-like"
          />
        ) : null}
      </ScrollView>
      <BottomBar>
        {exam ? (
          <ExamResultFooterButton
            rank={exam}
            passed={examPassed}
            retryLabel={t("puzzle.result.tryAgain")}
            retryTestID="puzzle-try-again"
            close={close}
            closeToMenu={closeToMenu}
          />
        ) : (
          <ModeButtonRow
            secondary={{
              title: t("puzzle.result.backToList"),
              icon: "list",
              onPress: backToList,
              testID: "puzzle-back-to-list",
            }}
            primary={{
              title: t("puzzle.result.tryAgain"),
              icon: "refresh",
              onPress: close,
              testID: "puzzle-try-again",
            }}
          />
        )}
      </BottomBar>
    </Screen>
  );
}

/** The page's and the section card's padding on both sides. */
const REPLAY_INSET = spacing.md * 4;

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  replay: {
    padding: spacing.md,
  },
  history: {
    gap: spacing.sm,
  },
  // Captioned like a `ListSection`, without its card: the panel is its own.
  sectionTitle: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
    paddingHorizontal: spacing.md,
  },
  peeks: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  meta: {
    fontSize: fontSize.sm,
  },
});
