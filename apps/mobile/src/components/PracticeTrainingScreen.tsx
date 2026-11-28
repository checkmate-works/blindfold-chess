import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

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
  children: ReactNode;
};

/**
 * The frame every untimed training screen renders inside: the body, the
 * running score, and the way out (plus skip, for modules that have it).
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
  children,
}: PracticeTrainingScreenProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();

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
