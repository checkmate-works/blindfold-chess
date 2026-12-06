import { useCallback, useEffect, useRef, useState } from "react";
import type { ScrollViewInstance } from "react-native";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter, useLocalSearchParams } from "expo-router";
import { validateFenFormat } from "@blindfold-chess/features/chess-core/fen";
import {
  EMPTY_BOARD_FEN,
  selectInitialPositions,
  summarizeFenSession,
} from "@blindfold-chess/features/fen-practice";
import {
  useFenPracticeSession,
  usePieceAccuracy,
} from "@blindfold-chess/features/fen-practice/client";
import { useCountdown } from "@blindfold-chess/features/practice-session";

import { BottomBar, Button, QuizTimer, Screen } from "../../../../components";
import {
  BoardTools,
  FenBoard,
  FenBoardEditor,
} from "../../../../features/fen/components";
import {
  isBoardEmpty,
  useProblemOrientation,
} from "../../../../features/fen/lib/board";
import {
  FROM_GUIDE,
  FROM_PUZZLE,
  displayParam,
  parseFenSessionParams,
  serializeFenResultParams,
  type FenSessionParams,
} from "../../../../features/fen/lib/route-params";
import { examProblemOf } from "@blindfold-chess/features/dojo-journey";
import {
  parseDisplayMode,
  type DisplayMode,
} from "@blindfold-chess/features/position-memory";
import { PiecesInfo } from "../../../../features/puzzle/components/PiecesInfo";
import { parseIntParam } from "../../../../lib/route-params";
import { useReturnToGame } from "../../../../navigation/use-return-to-game";
import {
  useTheme,
  spacing,
  fontSize,
  fontWeight,
  withAlpha,
} from "../../../../theme";

/**
 * Position memory, one problem per run. The web's session strings several
 * problems together; on a phone a problem is opened one at a time (a
 * featured problem's page, a guide's link card, an AI game's position
 * check, a dojo exam), so the run is that problem alone, stacked top-down as
 * the web's phases are:
 *
 * - memorize: "Memorize the Position" with the clock, the board (under the
 *   "3, 2, 1, START!" countdown) and "I've Memorized", nothing else;
 * - recreate: "Recreate" with the board tools and the empty board, then
 *   "View Again" and "Show Answer" side by side over Submit.
 *
 * Each step's actions are pinned in the footer, as the other sessions' and
 * a problem's Start are: the board editor with its palettes is taller than
 * a phone's screen, so buttons under it scrolled out of reach while the
 * player placed pieces, and the two steps' main actions sit in the same
 * place. "View Again" and "Show Answer" are in the footer too, as the
 * puzzle's "Show answer" is, in a row above Submit so the filled main
 * action is the one nearest the thumb; the footer then takes two rows from
 * the board, which scrolls under it.
 *
 * Submit and "Show Answer" both end the run, and the result screen shows
 * the problem: the web's per-problem result in between would only show the
 * same boards a second time behind a "View Results" button.
 *
 * The web's skip / quit links under the buttons are not ported. With one
 * problem per run they did the same thing (end it and show the answer), and
 * the header's × is already the way to stop, with the "Quit" wording every
 * other session uses. Skipping while the board is still on screen would
 * only show the answer the player is looking at, so the memorize step has no
 * way forward but "I've Memorized" (or the clock) and no way out but the ×.
 * On the recreation board the skip was giving up, so it is named for what
 * it does, "Show Answer", as the puzzle's is. A dojo exam leaves it out, as
 * the puzzle's exam does: an exam is answered or quit.
 *
 * Scoring is the FEN drill's (`useFenPracticeSession`); only the memorize
 * step in front of the recreation is this screen's.
 * "View Again" returns to it with a full clock and keeps the pieces placed
 * so far (the web's machine empties the board when the step ends again).
 *
 * Opened from an AI game (`from=game`, the board's "Recreate this
 * position"), the session is the web's mid-game position check:
 * `skipMemorize=1` starts on the empty board, since the memorising happened
 * during play and showing the position first would give the answer away,
 * so "View Again" is gone too; `start` is the game's starting position,
 * offered as a tool on the empty board; and the × and the result lead back
 * to the game.
 *
 * Opened from a puzzle's page (`from=puzzle`, "Just memorize this
 * position"), the session is the web's instant problem on the puzzle's
 * position: memorised and recreated without solving it, and the result
 * leads back to the puzzle.
 *
 * Opened from a featured problem's page (`id`), the session is the web's
 * single saved-position run: that one problem on the player's clock, and
 * the result records it and offers the like.
 *
 * `display=text` (from a featured problem's page or a puzzle's, on the
 * player's display mode) shows the memorize step as the piece list instead
 * of the board, as the web's text display mode does; the recreation is on
 * the board either way. A dojo exam ignores it.
 */
export default function PositionMemorySession() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<
    FenSessionParams & {
      seconds?: string;
      exam?: string;
      from?: string;
      skipMemorize?: string;
      start?: string;
      id?: string;
      display?: string;
    }
  >();
  // A dojo exam run (`exam` param) plays the exam's one problem with its own
  // clock, whatever else the link carries, so the position recreated is the
  // one the result screen sends for grading.
  const [examProblem] = useState(() =>
    examProblemOf(params.exam, "position_memory"),
  );
  const skipMemorize = !examProblem && params.skipMemorize === "1";
  const startFen =
    !examProblem && params.start && validateFenFormat(params.start)
      ? params.start
      : undefined;
  // A dojo exam is always memorised from the board, as on the web.
  const displayMode: DisplayMode = examProblem
    ? "board"
    : parseDisplayMode(params.display);
  const backToGame = useReturnToGame({ from: params.from, confirm: true });
  const memorizeSeconds =
    examProblem?.memorizeSeconds ??
    parseIntParam(params.seconds, {
      min: 1,
      fallback: 30,
    });

  // `usePieceAccuracy` resolves `pieceNames.<piece>` / `scoreDescriptions.<kind>`
  // relative to the namespace it is handed; on mobile that is `fen`, and the
  // web's `{piece}` placeholders are `{{piece}}` in the i18next resources.
  const translateFen = useCallback(
    (key: string, values?: Record<string, string>) => t(`fen.${key}`, values),
    [t],
  );
  const { pieceNames, accuracyDescriptions } = usePieceAccuracy(translateFen);

  // Read once, and only the first problem a link carries: the run is one
  // problem (see above).
  const [initialPositions] = useState(() => {
    const fens = examProblem
      ? [examProblem.fen]
      : parseFenSessionParams(params).fens.slice(0, 1);
    return selectInitialPositions(
      undefined,
      fens.length > 0 ? fens : undefined,
      1,
      false,
    );
  });

  const session = useFenPracticeSession({
    positions: initialPositions,
    pieceNames,
    accuracyDescriptions,
  });
  const {
    positions,
    phase,
    currentProblemIndex,
    originalPosition,
    recreatedPosition,
  } = session;

  // The web's pre-session countdown, once, before the first position shows.
  const { countdown } = useCountdown();

  // The index of the last problem whose memorise step is over; the step
  // runs whenever it lags the current problem.
  // Skipping it marks the first (only) problem memorised from the start.
  const [memorizedIndex, setMemorizedIndex] = useState(skipMemorize ? 0 : -1);
  const memorizing =
    phase === "recreate" && memorizedIndex < currentProblemIndex;
  const [secondsLeft, setSecondsLeft] = useState(memorizeSeconds);
  const clockRunning = memorizing && countdown === null;

  useEffect(() => {
    if (!clockRunning) return;
    setSecondsLeft(memorizeSeconds);
    const startedAt = Date.now();
    const timer = setInterval(() => {
      const left =
        memorizeSeconds - Math.floor((Date.now() - startedAt) / 1000);
      if (left <= 0) {
        clearInterval(timer);
        setMemorizedIndex(currentProblemIndex);
      } else {
        setSecondsLeft(left);
      }
    }, 250);
    return () => clearInterval(timer);
  }, [clockRunning, memorizeSeconds, currentProblemIndex]);

  const [flipped, toggleFlipped] = useProblemOrientation(
    currentProblemIndex,
    originalPosition?.isBlackToMove ?? false,
  );

  // Every phase change opens at the top of the column.
  const scrollRef = useRef<ScrollViewInstance>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [currentProblemIndex, phase, memorizing]);

  // A submitted problem is the end of the run: there is no next one, and
  // the result screen shows this one.
  const { finish, skip } = session;
  useEffect(() => {
    if (phase === "problem-result") finish();
  }, [phase, finish]);

  // Hand the summary to the result screen once the session ends, replacing
  // this route so "back" cannot re-enter a finished session. `session` is a
  // new object every render, so the ref keeps the hand-off to a single
  // navigation.
  const handedOff = useRef(false);
  useEffect(() => {
    if (phase !== "result" || handedOff.current) return;
    handedOff.current = true;
    const summary = summarizeFenSession(session);
    router.replace({
      pathname: "/practice/position-memory/result",
      params: {
        ...serializeFenResultParams(summary, positions.length),
        // A dojo exam run (`dojo/exams/[rank]`) is graded on the result
        // screen, from the recreated position in `results`.
        ...(examProblem && params.exam ? { exam: params.exam } : {}),
        // A guide's problem (`from=guide`) or a puzzle's position
        // (`from=puzzle`) leads back to where it was opened, and its "play
        // again" needs the problem it was, on the same clock.
        ...((params.from === FROM_GUIDE || params.from === FROM_PUZZLE) &&
        !examProblem
          ? {
              from: params.from,
              problems: params.problems ?? "",
              ...(params.seconds ? { seconds: params.seconds } : {}),
              ...displayParam(displayMode),
            }
          : {}),
        // A featured problem (`id`, opened from its page) is recorded and
        // liked against its id on the result.
        ...(params.id && !examProblem && !params.from ? { id: params.id } : {}),
        // A game's position check leads back to the game, and its "play
        // again" needs the problem and the game's starting position.
        ...(backToGame && !examProblem
          ? {
              from: params.from ?? "",
              problems: params.problems ?? "",
              ...(startFen ? { start: startFen } : {}),
            }
          : {}),
      },
    });
  }, [
    phase,
    session,
    positions.length,
    router,
    params.exam,
    params.from,
    params.problems,
    params.seconds,
    params.id,
    displayMode,
    examProblem,
    backToGame,
    startFen,
  ]);

  // Blank while the hand-off to the result screen is in flight.
  if (!originalPosition || phase !== "recreate") {
    return <Screen>{null}</Screen>;
  }

  const secondaryActions = [
    ...(skipMemorize
      ? []
      : [
          {
            title: t("positionMemory.session.viewAgain"),
            onPress: () => setMemorizedIndex(currentProblemIndex - 1),
            testID: "view-again",
          },
        ]),
    // Giving up leaves the problem unanswered, so the result still has it
    // to show, with the answer.
    ...(examProblem
      ? []
      : [
          {
            title: t("positionMemory.session.showAnswer"),
            onPress: skip,
            testID: "show-answer",
          },
        ]),
  ];

  return (
    // The footer pads the home indicator itself (`BottomBar`).
    <Screen edges={["left", "right"]}>
      <ScrollView ref={scrollRef} contentContainerStyle={styles.content}>
        {memorizing && (
          <>
            <View style={styles.memorizeHeader}>
              <Text
                style={[
                  styles.memorizeTitle,
                  { color: colors.mutedForeground },
                ]}
              >
                {t("positionMemory.session.memorize")}
              </Text>
              <View style={styles.clock}>
                <QuizTimer
                  timeRemaining={secondsLeft}
                  progress={secondsLeft / memorizeSeconds}
                  size={50}
                />
              </View>
            </View>

            <View
              style={displayMode === "text" ? styles.textPosition : undefined}
            >
              {displayMode === "text" ? (
                <PiecesInfo fen={originalPosition.fen} showSideToMove={false} />
              ) : (
                <FenBoard
                  fen={originalPosition.fen}
                  flipped={originalPosition.isBlackToMove}
                  showCoordinates
                />
              )}
              {countdown !== null && (
                <View
                  style={[
                    styles.countdown,
                    { backgroundColor: withAlpha(colors.background, 0.95) },
                  ]}
                  testID="countdown-overlay"
                >
                  <Text
                    style={[styles.countdownText, { color: colors.foreground }]}
                  >
                    {countdown > 0 ? countdown : "START!"}
                  </Text>
                </View>
              )}
            </View>
          </>
        )}

        {!memorizing && (
          <>
            <View style={styles.recreateHeader}>
              <Text
                style={[
                  styles.recreateTitle,
                  { color: colors.mutedForeground },
                ]}
              >
                {t("positionMemory.session.recreate")}
              </Text>
              <BoardTools
                boardEmpty={isBoardEmpty(recreatedPosition)}
                onClear={() => session.setRecreatedPosition(EMPTY_BOARD_FEN)}
                onFlip={toggleFlipped}
                onLoadStart={
                  startFen
                    ? () => session.setRecreatedPosition(startFen)
                    : undefined
                }
              />
            </View>

            <FenBoardEditor
              // A fresh editor per problem resets the palette to its default.
              key={currentProblemIndex}
              fen={recreatedPosition}
              onFenChange={session.setRecreatedPosition}
              flipped={flipped}
            />
          </>
        )}
      </ScrollView>
      <BottomBar style={styles.footer}>
        {!memorizing && secondaryActions.length > 0 && (
          <View style={styles.secondaryActions}>
            {secondaryActions.map((action) => (
              <Button
                key={action.testID}
                title={action.title}
                onPress={action.onPress}
                variant="secondary"
                style={styles.secondaryAction}
                testID={action.testID}
              />
            ))}
          </View>
        )}
        {memorizing ? (
          <Button
            title={t("positionMemory.session.memorized")}
            onPress={() => setMemorizedIndex(currentProblemIndex)}
            disabled={countdown !== null}
            size="lg"
            fullWidth
            testID="memorized"
          />
        ) : (
          <Button
            title={t("fen.session.submit")}
            onPress={session.submit}
            size="lg"
            fullWidth
            testID="submit"
          />
        )}
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // The web's `gap-6` column.
  content: {
    padding: spacing.lg,
    gap: spacing.lg,
  },
  // `relative flex items-center justify-center min-h-[50px]`, the clock at the right.
  memorizeHeader: {
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
  },
  memorizeTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.medium,
    textAlign: "center",
  },
  clock: {
    position: "absolute",
    right: 0,
  },
  // The piece list is shorter than the countdown's digits, so its frame
  // keeps room for them to cover it.
  textPosition: {
    minHeight: 128,
    justifyContent: "center",
  },
  countdown: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 6,
  },
  // `text-8xl font-black`.
  countdownText: {
    fontSize: 96,
    fontWeight: "900",
  },
  recreateHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  footer: {
    gap: spacing.sm,
  },
  // Equal widths, as `ModeButtonRow`'s: only Submit under them is filled.
  secondaryActions: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  secondaryAction: {
    flex: 1,
    flexBasis: 0,
    paddingHorizontal: spacing.sm,
  },
  recreateTitle: {
    flexShrink: 1,
    fontSize: fontSize.lg,
  },
});
