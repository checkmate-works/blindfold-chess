import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  MISS_BONUS,
  NO_ACCURACY_BONUS_MULTIPLIER,
  getModuleWeight,
} from "@blindfold-chess/features/exp";

import { BottomSheet } from "../../components/BottomSheet";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";

/**
 * The modules of the weight table, lightweight first, each with the
 * challenge `menuType` its weight is keyed by and the `practice.<i18nKey>`
 * title it is shown under. The web's table lists the same modules in the
 * same order.
 */
const WEIGHT_ROWS = [
  { menuType: "coordinate_quiz", i18nKey: "coordinateQuiz" },
  { menuType: "square_colors", i18nKey: "squareColors" },
  { menuType: "legal_moves", i18nKey: "legalMoves" },
  { menuType: "board_symmetry", i18nKey: "boardSymmetry" },
  { menuType: "position_memory", i18nKey: "positionMemory" },
  { menuType: "diagonal_quiz", i18nKey: "diagonalQuiz" },
  { menuType: "route_planner", i18nKey: "routePlanner" },
] as const;

/**
 * One row per rung of the miss-bonus ladder, plus the burst row the ladder
 * does not carry: `MISS_BONUS` stops at the last miss count that still
 * earns a bonus, and one more miss ends the challenge with
 * `NO_ACCURACY_BONUS_MULTIPLIER`. Derived rather than written out, so a
 * rung added or removed moves the table with it.
 */
const MISS_ROWS: { misses: number; multiplier: number }[] = [
  ...MISS_BONUS,
  {
    misses: (MISS_BONUS.at(-1)?.misses ?? -1) + 1,
    multiplier: NO_ACCURACY_BONUS_MULTIPLIER,
  },
];

/** `×1.5`, `×1.0`: at least one decimal, and never rounded away. */
function formatMultiplier(multiplier: number): string {
  const decimals = (multiplier.toString().split(".")[1] ?? "").length;
  return `×${multiplier.toFixed(Math.max(1, decimals))}`;
}

type Row = { key: string; label: string; value: string };

type Props = {
  visible: boolean;
  onClose: () => void;
};

/**
 * How Exp is earned: the challenge formula, its module weights and miss
 * bonus, and a line on AI games. Opened from the "?" beside the Exp a run
 * earned and beside the level bar on mypage — the two places the player
 * meets the number — rather than from an FAQ page of its own.
 *
 * The figures are the scoring constants the server grants by, so the
 * tables cannot drift from what a run actually earns.
 */
export function ExpHelpSheet({ visible, onClose }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const text = { color: colors.foreground };
  const muted = { color: colors.mutedForeground };
  const rowBorder = { borderBottomColor: colors.border };

  const table = (title: string, headers: [string, string], rows: Row[]) => (
    <View>
      <Text style={[styles.heading, text]}>{title}</Text>
      <View style={[styles.row, rowBorder]}>
        <Text style={[styles.cell, styles.headerCell, muted]}>
          {headers[0]}
        </Text>
        <Text style={[styles.value, styles.headerCell, muted]}>
          {headers[1]}
        </Text>
      </View>
      {rows.map((row) => (
        <View key={row.key} style={[styles.row, rowBorder]}>
          <Text style={[styles.cell, text]}>{row.label}</Text>
          <Text style={[styles.value, text]}>{row.value}</Text>
        </View>
      ))}
    </View>
  );

  const lastMissRow = MISS_ROWS.length - 1;

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      title={t("expHelp.title")}
      size="tall"
    >
      <View style={styles.body}>
        <Text style={[styles.paragraph, text]}>{t("expHelp.challenge")}</Text>
        <Text style={[styles.formula, text]}>{t("expHelp.formula")}</Text>
        {table(
          t("expHelp.moduleWeightTitle"),
          [t("expHelp.headerModule"), t("expHelp.headerWeight")],
          WEIGHT_ROWS.map(({ menuType, i18nKey }) => ({
            key: menuType,
            // practice.<i18nKey>.title: the list-card titles of WEIGHT_ROWS' modules
            label: t(`practice.${i18nKey}.title`),
            value: getModuleWeight(menuType).toString(),
          })),
        )}
        {table(
          t("expHelp.missBonusTitle"),
          [t("expHelp.headerMisses"), t("expHelp.headerMultiplier")],
          MISS_ROWS.map(({ misses, multiplier }, index) => ({
            key: String(misses),
            label:
              misses === 0
                ? t("expHelp.missesPerfect")
                : index === lastMissRow
                  ? t("expHelp.missesBurst", { count: misses })
                  : t("expHelp.misses", { count: misses }),
            value: formatMultiplier(multiplier),
          })),
        )}
        <Text style={[styles.paragraph, text]}>{t("expHelp.aiGame")}</Text>
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: {
    gap: spacing.lg,
    paddingBottom: spacing.lg,
  },
  paragraph: {
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  formula: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  heading: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    marginBottom: spacing.xs,
  },
  row: {
    flexDirection: "row",
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerCell: {
    fontWeight: fontWeight.medium,
  },
  cell: {
    flex: 1,
    fontSize: fontSize.sm,
  },
  value: {
    fontSize: fontSize.sm,
    fontVariant: ["tabular-nums"],
  },
});
