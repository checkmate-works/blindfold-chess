import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";

import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { useOpenRootScreen } from "../../navigation/use-open-root-screen";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import { rankLabel } from "../records/rank-label";
import { BeltBadge } from "./BeltBadge";
import { RankRequirementList } from "./RankRequirementList";
import type { RequirementMet } from "./requirement-met";
import { requirementsHref } from "./stage-target";
import { useDojoJourney } from "./use-dojo-journey";

/**
 * The sheet over a result whose run met one of a rank's requirements for
 * the first time without granting the rank (`challengeRequirementMet`,
 * `examRequirementMet`): the step between two rank-ups, said as it
 * happens rather than left for the player to find on the dojo tab.
 *
 * @description
 * A sheet for the same reason as `RankUpSheet`: it comes on some results
 * only, so a box among the result's cards would push them down when it
 * arrived, and it stays until closed. It shows at most a few times per
 * rank (once per requirement), so it does not wear out.
 *
 * It names the rank in its belt with how many of its requirements are met,
 * then lists them all (`RankRequirementList`), the one just met marked
 * done (`alsoMet`, since the journey learns of it only at its next sync)
 * and each one left a row straight into where it is met. That list is the
 * "what is left" and the way to it in one. "See requirements" opens the
 * rank's requirements screen, which also carries on to the next rank once
 * all are met. Both close the session modal first when drawn inside it
 * (`useOpenRootScreen`).
 *
 * Should the journey already count every requirement met (the server would
 * have granted the rank, so it only happens on stale progress), the sheet
 * stays down rather than say "2 / 2" with nothing left.
 */
export function RequirementMetSheet({
  met,
}: {
  readonly met: RequirementMet | undefined;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const openRootScreen = useOpenRootScreen();
  const { journeyOf } = useDojoJourney();
  const [closed, setClosed] = useState(false);
  const close = () => setClosed(true);
  const open = (href: Href) => {
    close();
    openRootScreen(href);
  };

  const journey = met ? journeyOf(met.rank) : undefined;
  const requirements = journey
    ? journey.steps.flatMap((step) =>
        step.kind === "requirement"
          ? [step.done || step.requirement === met?.requirement]
          : [],
      )
    : [];
  const done = requirements.filter(Boolean).length;
  const total = requirements.length;
  const visible = met !== undefined && done < total && !closed;

  return (
    <BottomSheet
      visible={visible}
      onClose={close}
      footer={
        met && (
          <View style={styles.footer}>
            <Button
              title={t("dojo.requirementMet.openRequirements")}
              fullWidth
              onPress={() => open(requirementsHref(met.rank))}
              testID="requirement-met-open-requirements"
            />
            <Button
              title={t("common.close")}
              variant="ghost"
              fullWidth
              onPress={close}
              testID="requirement-met-close"
            />
          </View>
        )
      }
    >
      {met && journey && (
        <View style={styles.body} testID="requirement-met-sheet">
          <View style={styles.headline}>
            <BeltBadge slug={met.rank} size={64} />
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: colors.foreground }]}
            >
              {t("dojo.requirementMet.title", {
                rank: rankLabel(met.rank, t),
              })}
            </Text>
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {t("dojo.requirementMet.progress", {
                done,
                total,
                rank: rankLabel(met.rank, t),
              })}
            </Text>
          </View>
          <RankRequirementList
            journey={journey}
            alsoMet={met.requirement}
            openScreen={open}
          />
        </View>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg },
  headline: {
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: spacing.sm,
  },
  title: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    textAlign: "center",
  },
  note: {
    fontSize: fontSize.sm,
    textAlign: "center",
  },
  footer: { gap: spacing.sm + spacing.xs, paddingTop: spacing.sm },
});
