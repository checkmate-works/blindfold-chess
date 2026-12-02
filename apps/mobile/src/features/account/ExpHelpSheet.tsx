import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  EXP_WEIGHT_TABLE_ORDER,
  MISS_BONUS_TABLE_ROWS,
  formatMultiplier,
  getModuleWeight,
  type ExpWeightTableModule,
} from "@blindfold-chess/features/exp";

import { BottomSheet } from "../../components/BottomSheet";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";

/**
 * The `practice.<i18nKey>` title each module of the weight table is shown
 * under, keyed by the challenge `menuType` its weight is keyed by. Typed
 * over the shared table order, so a module added there fails the typecheck
 * here until it has a title.
 */
const WEIGHT_ROW_I18N_KEYS = {
  coordinate_quiz: "coordinateQuiz",
  square_colors: "squareColors",
  legal_moves: "legalMoves",
  board_symmetry: "boardSymmetry",
  position_memory: "positionMemory",
  diagonal_quiz: "diagonalQuiz",
  route_planner: "routePlanner",
} as const satisfies Record<ExpWeightTableModule, string>;

const WEIGHT_ROWS = EXP_WEIGHT_TABLE_ORDER.map((menuType) => ({
  menuType,
  i18nKey: WEIGHT_ROW_I18N_KEYS[menuType],
}));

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

  const lastMissRow = MISS_BONUS_TABLE_ROWS.length - 1;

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
          MISS_BONUS_TABLE_ROWS.map(({ misses, multiplier }, index) => ({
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
