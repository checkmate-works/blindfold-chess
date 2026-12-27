import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { Href } from "expo-router";
import { useTranslation } from "react-i18next";
import { nextRankSlug } from "@blindfold-chess/features/dojo-ranks";

import { BottomSheet } from "../../components/BottomSheet";
import { Button } from "../../components/Button";
import { useOpenRootScreen } from "../../navigation/use-open-root-screen";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import { rankLabel } from "../records/rank-label";
import { BeltBadge } from "./BeltBadge";
import { RankGoalCard } from "./RankGoalCard";
import { rankUpHeadline } from "./rank-up";

/**
 * The rank-up announcement: a sheet that comes up over a result once the
 * server says the run granted a rank, as the web's achievement modal does.
 *
 * @description
 * A rank-up is rare, so it gets a layer of its own rather than a box in
 * the result: a box that appears only sometimes either holds room on every
 * result for nothing or pushes the cards under it down when it arrives,
 * and a snackbar would be gone in four seconds while the player is still
 * reading their score. The sheet stays until the player closes it.
 *
 * It names the highest rank granted (`rankUpHeadline`) in that rank's belt,
 * then puts the next rank under it as the next goal, with a button on to
 * that rank's screen, which is where the next rank starts (its guide and
 * practice). The web's modal led to the ranks list; the app has no such
 * list, and the next rank is what the player does next. On 1dan, the top,
 * the sheet says every rank is held and offers only Close.
 *
 * Render it with the run's granted slugs; it opens by itself once there is
 * a rank to announce and does not come back after it is closed. The rank
 * button closes the session modal first when drawn inside it
 * (`useOpenRootScreen`), so the rank screen opens over the setup.
 *
 * A screen with a sheet of its own (the AI game's finish sheet) holds this
 * one back with `held` while its own is up, since the OS presents one sheet
 * at a time, and learns from `onClose` when the player is done with it.
 */
export function RankUpSheet({
  granted,
  held = false,
  onClose,
}: {
  /** Every rank slug the run granted, as the server listed them. */
  readonly granted: readonly string[];
  /** Keeps the sheet down for now, without counting as closed. */
  readonly held?: boolean;
  /** Called once, when the player closes the sheet. */
  readonly onClose?: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const openRootScreen = useOpenRootScreen();
  const [closed, setClosed] = useState(false);
  const rank = rankUpHeadline(granted);
  const next = rank ? nextRankSlug(rank) : undefined;
  const close = () => {
    if (closed) return;
    setClosed(true);
    onClose?.();
  };

  return (
    <BottomSheet
      visible={rank !== undefined && !closed && !held}
      onClose={close}
      footer={
        rank && (
          <View style={styles.footer}>
            {next && (
              <Button
                title={t("dojo.rankUp.openNext")}
                fullWidth
                onPress={() => {
                  close();
                  openRootScreen(`/dojo/ranks/${next}` as Href);
                }}
                testID="rank-up-open-next"
              />
            )}
            <Button
              title={t("common.close")}
              variant="ghost"
              fullWidth
              onPress={close}
              testID="rank-up-close"
            />
          </View>
        )
      }
    >
      {rank && (
        <View style={styles.body} testID="rank-up-sheet">
          <View style={styles.headline}>
            <BeltBadge slug={rank} size={64} />
            <Text
              accessibilityRole="header"
              style={[styles.title, { color: colors.foreground }]}
            >
              {t("challenge.promoted", { rank: rankLabel(rank, t) })}
            </Text>
          </View>
          {next ? (
            <RankGoalCard slug={next} eyebrow={t("dojo.nextRank")} />
          ) : (
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {t("dojo.allAchieved")}
            </Text>
          )}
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
