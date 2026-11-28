import { useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { routeNameBelow } from "../../navigation/route-below";
import { useCloseSession } from "../../navigation/use-close-session";
import { fontSize, spacing, useTheme } from "../../theme";
import { SignInRow } from "../account/SignInRow";
import { ResultLikeButton } from "../likes/LikeButton";
import { saveMemoryPositionResult } from "./memory-positions-api";

const LIST_HREF = "/practice/position-memory";

/**
 * What a featured problem's result adds under the run's scores, in the
 * puzzle result's order: "Your result was recorded" once the server took a
 * signed-in player's run (free-play EXP, as the web grants for a saved
 * position), the sign-in row for a signed-out player — the run is one an
 * account would keep — and the like.
 *
 * `correctCount` is the pieces placed right and `mistakes` the wrong,
 * missing and extra ones, the web's single-position counts.
 */
export function FeaturedProblemResult({
  id,
  correctCount,
  mistakes,
}: {
  id: string;
  correctCount: number;
  mistakes: number;
}) {
  const { t } = useTranslation();
  const { feedbackColors } = useTheme();
  const auth = useAuth();
  const [recorded, setRecorded] = useState(false);
  const sent = useRef(false);

  useEffect(() => {
    if (sent.current || auth.status !== "signedIn" || correctCount === 0) {
      return;
    }
    sent.current = true;
    void saveMemoryPositionResult({
      positionId: id,
      correctCount,
      mistakes,
    }).then(setRecorded);
  }, [auth.status, id, correctCount, mistakes]);

  return (
    <View style={styles.column}>
      {recorded && (
        <Text style={[styles.meta, { color: feedbackColors.success }]}>
          {t("positionMemory.result.recorded")}
        </Text>
      )}
      {auth.status === "signedOut" && (
        <SignInRow
          ionicon="grid"
          benefit={t("positionMemory.result.signInBenefit")}
          testID="memory-position-sign-in"
        />
      )}
      <ResultLikeButton
        target={{ kind: "memoryPosition", id }}
        label={t("positionMemory.result.likeCta")}
        likedLabel={t("positionMemory.result.likedCta")}
        testID="memory-position-like"
      />
    </View>
  );
}

/**
 * Back to List for a featured problem's result, as the puzzle result's:
 * opened from the setup screen's list (list → problem → this modal), it
 * pops back to the list; opened from a problem reached without it, it
 * closes onto the problem and puts the list in its place, so back from the
 * list does not show the problem again.
 */
export function useBackToFeaturedList(): () => void {
  const router = useRouter();
  const navigation = useNavigation();
  const { close } = useCloseSession(LIST_HREF);
  return () => {
    const below = navigation.getParent()?.getState();
    if (
      below?.routes.some(
        (route) => route.name === "practice/position-memory/index",
      )
    ) {
      router.dismissTo(LIST_HREF);
    } else if (routeNameBelow(below) === "practice/position-memory/[id]") {
      close();
      router.replace(LIST_HREF);
    } else {
      close();
    }
  };
}

const styles = StyleSheet.create({
  column: {
    gap: spacing.lg,
    marginTop: spacing.lg,
  },
  meta: {
    fontSize: fontSize.sm,
  },
});
