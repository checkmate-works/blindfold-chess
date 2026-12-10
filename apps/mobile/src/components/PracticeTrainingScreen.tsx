import { useLayoutEffect } from "react";
import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { useNavigation, useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";

import { BottomBar, BottomBarCaption } from "./BottomBar";
import { Button } from "./Button";
import { Screen } from "./Screen";
import { SessionPanes } from "./SessionPanes";
import { SessionScreen } from "./SessionScreen";
import { ScoreFooter } from "./ScoreFooter";
import { SessionCloseButton } from "../navigation/SessionCloseButton";
import { postScreenNotice } from "../navigation/screen-notice";
import { useTheme, spacing } from "../theme";

type PracticeTrainingScreenProps = {
  /** False until the first question batch exists; renders a loading gate. */
  isReady: boolean;
  correctCount: number;
  incorrectCount: number;
  /**
   * Skips the current question. Shown under the body when given — pass
   * `undefined` while a result is on screen to hide it, as the web does.
   */
  onSkip?: () => void;
  /** Leaves training: what the header's × does. */
  onEnd: () => void;
  /**
   * The module's challenge session, with the settings this run was started
   * on (the board orientation, the piece), so "Take the Challenge" switches
   * mode without a trip back to the setup screen — the web's
   * `TrainingChallengeCTA`. The challenge replaces the training screen
   * inside the session modal, so its × and its result still return to the
   * setup the training came from.
   */
  challengeHref: Href;
  /**
   * The one way on while an answer's feedback is on screen (Next Problem in
   * route planner and diagonal quiz). Given, the bar holds it alone, and the score, skip, End
   * and the challenge pitch step aside: under a feedback board they pushed
   * it past a phone's height so it scrolled, and a second full-width
   * primary button next to the pitch's read as two equal choices. The
   * header's × still leaves, and the score is back with the next question.
   */
  feedbackAction?: ReactNode;
  /**
   * The training's board, for a module that has one: as
   * `PracticeSessionScreen`'s `board`. On a phone it sits between `lead`
   * and `children`; on a tablet on its side it takes the left of the
   * window and everything else stands beside it.
   */
  board?: ReactNode;
  /** With `board`: what stands above the board on a phone. */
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
 * The frame every untimed training screen renders inside: the body, the
 * skip (for modules that have it), the running score, and the pitch to
 * switch to the module's challenge.
 *
 * The counterpart of `PracticeSessionScreen` for training mode. There is no
 * countdown, clock or result screen — training never ends on its own — so
 * the player ends it, which goes back to the setup screen the training was
 * started from (the web goes back to the module page the same way).
 * Training runs inside the full-screen session modal, which has no swipe to
 * dismiss; the stack hides the header's back button and puts the session
 * close button there instead. That × is how the run ends: it leaves without
 * asking, since nothing is lost by leaving, and the setup screen it lands
 * on says the run ended, as the web's "Training ended" toast does. The
 * web's End link under the score is not ported: it did what the × does,
 * and a second exit drawn as a text link read as a web page.
 *
 * Skip is not a way out but an answer ("I don't know"), so it sits under
 * the body, where the player answers, as a low-emphasis button with space
 * before the running score.
 */
export function PracticeTrainingScreen({
  isReady,
  correctCount,
  incorrectCount,
  onSkip,
  onEnd,
  challengeHref,
  feedbackAction,
  board,
  lead,
  bodyStyle,
  children,
}: PracticeTrainingScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();

  // The stack registers a plain × (`moduleSessionScreens`); swap in one that
  // also posts the "Training ended" notice.
  const navigation = useNavigation();
  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <SessionCloseButton
          onClose={() => {
            onEnd();
            postScreenNotice({ kind: "trainingEnded" });
          }}
        />
      ),
    });
  }, [navigation, onEnd]);

  if (!isReady) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.page }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  const Frame = board ? SessionScreen : Screen;
  // With a board, everything under it on a phone is the controls pane's
  // content on a tablet on its side.
  const arrange = (rest: ReactNode, bar: ReactNode) =>
    board ? (
      <SessionPanes
        board={board}
        bodyStyle={bodyStyle}
        lead={lead}
        footer={bar}
      >
        {rest}
      </SessionPanes>
    ) : (
      <>
        {rest}
        {bar}
      </>
    );

  if (feedbackAction) {
    return (
      <Frame edges={[]}>
        {arrange(children, <BottomBar>{feedbackAction}</BottomBar>)}
      </Frame>
    );
  }

  return (
    <Frame edges={[]}>
      {arrange(
        <>
          {children}

          {onSkip && (
            <View style={styles.skip}>
              <Button
                title={t("common.skip")}
                icon="play-skip-forward"
                onPress={onSkip}
                variant="ghost"
                testID="training-skip"
              />
            </View>
          )}

          <ScoreFooter
            correctCount={correctCount}
            incorrectCount={incorrectCount}
            style={onSkip ? styles.scoreAfterSkip : undefined}
          />
        </>,
        // The same bar, caption and button size as the setup screen's
        // footer, so the switch to the scored mode sits where that screen's
        // Challenge button did. One button, not a pair: training's own way
        // out is the header's ×.
        <BottomBar>
          <BottomBarCaption>{t("common.readyForChallenge")}</BottomBarCaption>
          <Button
            title={t("common.goToChallenge")}
            onPress={() => router.replace(challengeHref)}
            icon="play"
            size="lg"
            fullWidth
            testID="training-go-to-challenge"
          />
        </BottomBar>,
      )}
    </Frame>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  // Redistribute the footer whitespace without reducing the answer area.
  scoreAfterSkip: {
    paddingBottom: spacing.xl,
  },
  /** Centred under the body, at its own width rather than the screen's. */
  skip: {
    alignItems: "center",
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.md,
    paddingBottom: spacing.lg,
  },
});
