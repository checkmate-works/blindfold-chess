import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";

import { BottomBar, BottomBarCaption } from "./BottomBar";
import { Button } from "./Button";
import { Screen } from "./Screen";
import { ScoreFooter } from "./ScoreFooter";
import { SessionTextAction } from "./SessionTextAction";
import { postScreenNotice } from "../navigation/screen-notice";
import { useTheme, spacing } from "../theme";

type PracticeTrainingScreenProps = {
  /** False until the first question batch exists; renders a loading gate. */
  isReady: boolean;
  correctCount: number;
  incorrectCount: number;
  /**
   * Skips the current question. Shown above "End" when given — pass
   * `undefined` while a result is on screen to hide it, as the web does.
   */
  onSkip?: () => void;
  /** Leaves training. */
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
   * The one way on while an answer's feedback is on screen (route planner's
   * Next Problem). Given, the bar holds it alone, and the score, skip, End
   * and the challenge pitch step aside: under a feedback board they pushed
   * it past a phone's height so it scrolled, and a second full-width
   * primary button next to the pitch's read as two equal choices. The
   * header's × still leaves, and the score is back with the next question.
   */
  feedbackAction?: ReactNode;
  children: ReactNode;
};

/**
 * The frame every untimed training screen renders inside: the body, the
 * running score, the way out (plus skip, for modules that have it), and the
 * pitch to switch to the module's challenge.
 *
 * The counterpart of `PracticeSessionScreen` for training mode. There is no
 * countdown, clock or result screen — training never ends on its own — so
 * the player ends it, which goes back to the setup screen the training was
 * started from (the web goes back to the module page the same way).
 * Training runs inside the full-screen session modal, which has no swipe to
 * dismiss; the stack hides the header's back button and puts the session
 * close button there instead, and that button leaves without asking, since
 * nothing is lost by leaving.
 */
export function PracticeTrainingScreen({
  isReady,
  correctCount,
  incorrectCount,
  onSkip,
  onEnd,
  challengeHref,
  feedbackAction,
  children,
}: PracticeTrainingScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();

  if (!isReady) {
    return (
      <View style={[styles.loading, { backgroundColor: colors.page }]}>
        <ActivityIndicator size="large" color={colors.primary} />
      </View>
    );
  }

  if (feedbackAction) {
    return (
      <Screen edges={[]}>
        {children}
        <BottomBar>{feedbackAction}</BottomBar>
      </Screen>
    );
  }

  return (
    <Screen edges={[]}>
      {children}

      <ScoreFooter
        correctCount={correctCount}
        incorrectCount={incorrectCount}
        style={styles.score}
      />

      <View style={styles.actions}>
        {onSkip && (
          <SessionTextAction title={t("common.skip")} onPress={onSkip} />
        )}
        <SessionTextAction
          title={t("common.endTraining")}
          onPress={() => {
            // The setup screen it goes back to says the run ended, as the
            // web's "Training ended" toast does. The header's × leaves
            // without a word: it is a dismissal, not the run's end.
            onEnd();
            postScreenNotice({ kind: "trainingEnded" });
          }}
          testID="training-end"
        />
      </View>

      {/* The same bar, caption and button size as the setup screen's
          footer, so the switch to the scored mode sits where that screen's
          Challenge button did. One button, not a pair: training's own way
          out is the End link above. */}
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
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  /**
   * The same spacing as a challenge's score and Quit link
   * (`PracticeSessionScreen`): nothing under the score, then 24 above the
   * text actions and 24 under them, so the two modes' footers line up.
   * The actions stack without a gap of their own, since each is already a
   * 44pt (iOS) / 48dp (Android) row around a 20pt label.
   */
  score: {
    paddingBottom: 0,
  },
  actions: {
    paddingTop: spacing.lg,
    paddingBottom: spacing.lg,
  },
});
