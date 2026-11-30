import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button } from "./Button";
import { Screen } from "./Screen";
import { ScoreFooter } from "./ScoreFooter";
import { SessionTextAction } from "./SessionTextAction";
import { postScreenNotice } from "../navigation/screen-notice";
import { useTheme, spacing, fontSize } from "../theme";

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

  return (
    <Screen edges={["bottom"]}>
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

      <View style={[styles.challenge, { borderTopColor: colors.panelBorder }]}>
        <Text style={[styles.challengePrompt, { color: colors.foreground }]}>
          {t("common.readyForChallenge")}
        </Text>
        <Button
          title={t("common.goToChallenge")}
          onPress={() => router.replace(challengeHref)}
          icon="play"
          fullWidth
          testID="training-go-to-challenge"
        />
      </View>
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
  /**
   * The pitch to switch to the scored mode, set off from the training's own
   * controls by a rule as the web's `<hr>` does. The screen has no scroll
   * view, so it stays one line and one button tall to leave the board its
   * room on a small phone.
   */
  challenge: {
    borderTopWidth: 1,
    paddingTop: spacing.md,
    paddingHorizontal: spacing.md,
    paddingBottom: spacing.md,
    gap: spacing.sm,
    alignItems: "center",
  },
  challengePrompt: {
    fontSize: fontSize.md,
    fontWeight: "500",
  },
});
