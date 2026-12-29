import Ionicons from "@react-native-vector-icons/ionicons";
import { PracticeIcon, isPracticeIconName } from "@blindfold-chess/icons";
import { practiceLevel } from "@blindfold-chess/features/practice-registry";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useRouter, type Href } from "expo-router";
import { useTranslation } from "react-i18next";
import type { RankSlug } from "@blindfold-chess/features/dojo-ranks";

import { DoneMark } from "../../components/DoneMark";
import { useListIconGlyph } from "../../components/List";
import {
  practiceModuleRoute,
  type MobilePracticeModule,
} from "../../navigation/practice-modules";
import { borderRadius, fontWeight, spacing, useTheme } from "../../theme";
import { RankPill } from "../dojo/RankPill";
import type { PracticeProgressLabel } from "./practice-progress";
import { practiceMenuType, practiceModuleRank } from "./rank-filter";
import { PracticeLevelLabel } from "./PracticeLevelLabel";
import { PracticeCardVisual } from "./PracticeCardVisual";

type Props = {
  module: MobilePracticeModule;
  progress?: PracticeProgressLabel;
  title?: string;
  /**
   * Makes the rank pill a button that opens the rank's introduction
   * (`RankSheet`). Left out, the pill is only a label.
   */
  onRankPress?: (rank: RankSlug) => void;
};

/**
 * One entry point to setup, shared by the catalogue and featured practices.
 *
 * @description
 * Laid out like a phone app's link card and kept short, so a screen holds
 * several: the difficulty band on a small line over the title
 * (`PracticeLevelLabel`), the title after the practice's own icon (the web's card shows
 * the same one, in the same blue) with the rank's belt pill beside it, the worked
 * example, then one footer line — the progress mark on the left ("Tried",
 * or "Tried n / N" while several challenges on its rank are under way) and
 * "Details ›" on the right, which says the card opens a page rather than
 * starting a run. The description is not drawn (the setup screen opens
 * with it) but is still read out with the card.
 *
 * The pill is the card's only other target: with `onRankPress` it opens
 * the rank's introduction instead of the setup.
 */
export function PracticeCard({
  module,
  progress,
  title: titleOverride,
  onRankPress,
}: Props) {
  const { colors } = useTheme();
  const iconColor = useListIconGlyph("blue");
  const { t } = useTranslation();
  const router = useRouter();
  // practice.<i18nKey>.title / .description: the same keys as the module registry.
  const title = titleOverride ?? t(`practice.${module.i18nKey}.title`);
  const description = t(`practice.${module.i18nKey}.description`);
  const rank = practiceModuleRank(module);
  const menuType = practiceMenuType(module);
  const level = practiceLevel(menuType);
  // practice.levels.beginner, practice.levels.intermediate,
  // practice.levels.advanced, practice.levels.expert,
  // practice.levels.introduction
  const levelLabel = t(`practice.levels.${level}`);
  // ranks.names.mukyu, ranks.names.5kyu, ranks.names.4kyu,
  // ranks.names.3kyu, ranks.names.2kyu, ranks.names.1kyu, ranks.names.1dan
  const rankLabel = rank ? t(`ranks.names.${rank}`) : undefined;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[
        title,
        levelLabel,
        rankLabel,
        description,
        progress?.accessibilityLabel,
      ]
        .filter(Boolean)
        .join(", ")}
      testID={`practice-${module.slug}`}
      onPress={() =>
        router.push(`/practice/${practiceModuleRoute(module)}` as Href)
      }
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? colors.muted : colors.card,
          borderColor: colors.panelBorder,
        },
      ]}
    >
      {/* Read out with the card (`levelLabel`), so hidden from the
          screen reader here. */}
      <View
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <PracticeLevelLabel level={level} />
      </View>
      <View style={styles.header}>
        <View style={styles.titleRow}>
          {isPracticeIconName(menuType) && (
            <PracticeIcon name={menuType} size={20} color={iconColor} />
          )}
          <Text style={[styles.title, { color: colors.foreground }]}>
            {title}
          </Text>
        </View>
        {rank && rankLabel && (
          <RankPill
            slug={rank}
            label={rankLabel}
            onPress={onRankPress ? () => onRankPress(rank) : undefined}
            accessibilityLabel={t("practice.rankSheet.pillLabel", {
              rank: rankLabel,
            })}
          />
        )}
      </View>
      <PracticeCardVisual slug={module.slug} />
      <View style={[styles.footer, progress && styles.footerWithMark]}>
        {progress && (
          // A practice with every challenge tried is the green "done" chip;
          // a count ("Tried 1 / 3") is still under way, so it stays neutral.
          <View
            style={[
              styles.progress,
              {
                backgroundColor:
                  progress.kind === "done" ? colors.successSoft : colors.muted,
              },
            ]}
          >
            {progress.kind === "done" && <DoneMark size="sm" />}
            <Text
              style={[
                styles.progressLabel,
                {
                  color:
                    progress.kind === "done"
                      ? colors.successSoftForeground
                      : colors.mutedForeground,
                },
              ]}
            >
              {progress.accessibilityLabel}
            </Text>
          </View>
        )}
        <View style={styles.detail}>
          <Text style={[styles.detailLabel, { color: colors.linkPrimary }]}>
            {t("practice.details")}
          </Text>
          <Ionicons
            name="chevron-forward"
            size={16}
            color={colors.linkPrimary}
          />
        </View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // `flexGrow` fills the cell when the card shares a row with a taller one
  // (`CollectionGrid` in two columns), so the row's frames line up; in a
  // single column there is no spare height and it does nothing.
  card: {
    flexGrow: 1,
    borderWidth: 1,
    borderRadius: borderRadius.xl,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    gap: 10,
  },
  header: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
  },
  // The icon sits on the title's first line (its 22pt line height), and a
  // title that wraps continues under the title, not under the icon.
  titleRow: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    paddingTop: 1,
  },
  title: {
    flex: 1,
    fontSize: 16,
    lineHeight: 22,
    fontWeight: fontWeight.bold,
  },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: spacing.sm,
  },
  footerWithMark: { justifyContent: "space-between" },
  progress: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: 24,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.sm,
    flexShrink: 1,
  },
  progressLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: fontWeight.bold,
    flexShrink: 1,
  },
  detail: { flexDirection: "row", alignItems: "center" },
  detailLabel: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: fontWeight.semibold,
  },
});
