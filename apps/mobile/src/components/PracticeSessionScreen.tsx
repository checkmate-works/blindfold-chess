import { Screen } from "./Screen";
import { SessionPanes } from "./SessionPanes";
import { SessionScreen } from "./SessionScreen";
import { useLayoutEffect } from "react";
import type { ReactNode } from "react";
import { useNavigation } from "expo-router";
import { View, StyleSheet } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CountdownOverlay } from "./CountdownOverlay";
import { LivesIndicator } from "./LivesIndicator";
import { QuizTimer } from "./QuizTimer";
import { ScoreFooter } from "./ScoreFooter";
import { SessionCloseButton } from "../navigation/SessionCloseButton";
import { spacing } from "../theme";

type PracticeSessionScreenProps = {
  /** Seconds left on the "get ready" overlay, or null once the quiz is live. */
  countdown: number | null;
  timeRemaining: number;
  /** Fraction of the time limit still on the clock, 0–1. */
  progress: number;
  correctCount: number;
  incorrectCount: number;
  /**
   * Hearts for a session with a mistake limit, shown beside the close
   * button — the left end of the top row, where the web's
   * `ChallengeStatusHeader` puts them. Omitted → no hearts.
   */
  lives?: { readonly remaining: number; readonly max: number };
  /**
   * Finishing this run would be recorded: a challenge with a server attempt
   * (`attemptId` set). Quitting one says the run goes unrecorded; quitting
   * a run that never would be (quadrants, or a signed-out challenge) does
   * not, or it reads as if quitting had lost a record.
   */
  recorded: boolean;
  /**
   * The stack draws this session's header (the module's `sessionHeader`):
   * the × is there, so the top row holds only the hearts on the left and the
   * clock on the right, as the web's `ChallengeStatusHeader` does, and the
   * header clears the status bar. The × is the run's only way out: the
   * web's "Quit" link under the score (`ChallengeQuitControl`) is not
   * ported, since it did what the × does and a second exit under the score
   * read as a web page. Omitted → no header: the × leads the top row and
   * the frame clears the status bar itself.
   */
  headerShown?: boolean;
  /**
   * The body draws the countdown itself — over its board, as the web does —
   * so the frame keeps the rows and the body on screen during it instead of
   * covering the screen with its own countdown. The body must then also keep
   * its input shut and its question hidden until `countdown` is null.
   */
  countdownInBody?: boolean;
  /** Tightens the score footer's spacing where the body already pads itself. */
  footerStyle?: StyleProp<ViewStyle>;
  /**
   * The session's board, for a session that has one. The frame then lays
   * the session out with `SessionPanes`: on a phone the board sits between
   * `lead` and `children` under the top row, as it would as a child; on a
   * tablet on its side it takes the left of the window, and the top row,
   * `lead`, `children` and the score stand beside it. Without it the
   * session is one column whatever the window.
   */
  board?: ReactNode;
  /** With `board`: what stands above the board on a phone (whose turn it is). */
  lead?: ReactNode;
  /**
   * With `board`: the style of an element around `lead` and the board on a
   * phone (`SessionPanes`' `bodyStyle`): the padding or centring the
   * session's body had as one block.
   */
  bodyStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
};

/**
 * The frame every timed practice session renders inside: the countdown
 * overlay, the top row (hearts on the left — after the close button when the
 * session has no stack header — and the clock on the right), the body, and
 * the running score.
 *
 * @description
 * Sibling of `PracticeSetupScreen` and `PracticeResultScreen` — the third
 * screen in each timed module's flow. It holds what every timed session
 * would otherwise repeat: the safe area, the `{countdown === null && ...}`
 * gate, the right-aligned timer row and the score footer.
 *
 * The untimed sessions (fen, knight-tour, position-memory, recall, puzzle) have
 * no countdown or clock, so there is nothing here for them.
 */
export function PracticeSessionScreen({
  countdown,
  timeRemaining,
  progress,
  correctCount,
  incorrectCount,
  lives,
  recorded,
  headerShown = false,
  countdownInBody = false,
  footerStyle,
  board,
  lead,
  bodyStyle,
  children,
}: PracticeSessionScreenProps) {
  // The header's × is registered with the stack (`moduleSessionScreens`),
  // which cannot know whether this run is recorded: that is decided by the
  // challenge gate after the screen is registered. Swap in one that knows.
  const navigation = useNavigation();
  useLayoutEffect(() => {
    if (!headerShown) return;
    navigation.setOptions({
      headerLeft: () => <SessionCloseButton confirm recorded={recorded} />,
    });
  }, [headerShown, navigation, recorded]);

  // The top inset is padded from the provider's value rather than left to
  // `Screen`'s `SafeAreaView`: in this header-less screen of the
  // full-screen session modal the view's own top inset came out as 0 on iOS
  // (Expo SDK 58, iPhone 17 simulator), so the close button, hearts and clock
  // sat under the status bar. Under a stack header the header clears it.
  const insets = useSafeAreaInsets();
  const Frame = board ? SessionScreen : Screen;
  const timerRow = (
    <View style={styles.timerRow}>
      <View style={styles.leading}>
        {!headerShown && <SessionCloseButton confirm recorded={recorded} />}
        {lives && (
          <LivesIndicator remaining={lives.remaining} max={lives.max} />
        )}
      </View>
      <View style={styles.spacer} />
      <QuizTimer timeRemaining={timeRemaining} progress={progress} size={50} />
    </View>
  );
  const score = (
    <ScoreFooter
      correctCount={correctCount}
      incorrectCount={incorrectCount}
      style={footerStyle}
    />
  );
  return (
    <Frame
      edges={["bottom", "left", "right"]}
      style={{ paddingTop: headerShown ? 0 : insets.top }}
    >
      {!countdownInBody && <CountdownOverlay countdown={countdown} />}

      {(countdown === null || countdownInBody) &&
        (board ? (
          <SessionPanes
            board={board}
            bodyStyle={bodyStyle}
            top={timerRow}
            lead={lead}
          >
            {children}
            {score}
          </SessionPanes>
        ) : (
          <>
            {timerRow}
            {children}
            {score}
          </>
        ))}
    </Frame>
  );
}

/**
 * Body-section styles shared by the session screens above. Kept beside the
 * frame rather than copied into each module, since a change to the question
 * area's padding should move all of them together.
 */
export const practiceSessionStyles = StyleSheet.create({
  /** Centres the question in the space between the timer and the input. */
  questionContainer: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: spacing.lg,
  },
  /** The input area sitting directly above the score footer. */
  bottomSection: {
    paddingHorizontal: spacing.lg,
    paddingBottom: spacing.md,
  },
});

const styles = StyleSheet.create({
  timerRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
  },
  leading: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.md,
  },
  spacer: {
    flex: 1,
  },
});
