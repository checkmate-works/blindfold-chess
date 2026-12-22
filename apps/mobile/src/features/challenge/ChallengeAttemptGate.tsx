import type { ReactNode } from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import type {
  ChallengeAttemptReady,
  ChallengeStartFailure,
} from "@blindfold-chess/features/challenge-attempt";
import type { ChallengeMenuType } from "@blindfold-chess/features/practice-registry";

import { Button, Screen } from "../../components";
import { useTheme, fontSize, spacing } from "../../theme";
import { useChallengeAttempt } from "./useChallengeAttempt";

const START_FAILURE_MESSAGE_KEYS = {
  rateLimited: "challenge.startRateLimited",
  sessionExpired: "challenge.startSessionExpired",
  failed: "challenge.startFailed",
} as const satisfies Record<ChallengeStartFailure, string>;

type Props<Q> = {
  menuType: ChallengeMenuType;
  settings: unknown;
  /** Rendered once the attempt is decided; the session mounts here. */
  children: (attempt: ChallengeAttemptReady<Q>) => ReactNode;
};

/**
 * Holds a challenge session back until it is known whether the run is
 * recorded (the web's `ChallengeAttemptGate`): the shared session hooks read
 * `remote` on mount only, so the session must not mount before it.
 *
 * Draws no close button of its own: every gated session sits under the
 * stack header that the module's `sessionHeader` turns on, and that header's
 * × is already on screen while the gate waits. A second one here showed as
 * two ×s, one above the other, until the session mounted.
 */
export function ChallengeAttemptGate<Q>({
  menuType,
  settings,
  children,
}: Props<Q>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const state = useChallengeAttempt<Q>(menuType, settings);

  if (state.status === "ready") return <>{children(state)}</>;

  return (
    <Screen>
      <View style={styles.center}>
        {state.status === "loading" ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : (
          <>
            <Text style={[styles.message, { color: colors.foreground }]}>
              {t(START_FAILURE_MESSAGE_KEYS[state.reason])}
            </Text>
            <Button title={t("challenge.retry")} onPress={state.retry} />
          </>
        )}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
    gap: spacing.md,
  },
  message: {
    fontSize: fontSize.md,
    textAlign: "center",
  },
});
