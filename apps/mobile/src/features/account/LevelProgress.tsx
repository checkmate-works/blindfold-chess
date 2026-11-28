import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../theme";
import { levelBarOf } from "./level-progress";

/**
 * The web mypage's level progress under the avatar and name: "Level 5" and
 * "120 / 300 Exp" on one line, the bar, then the Exp left to the next level.
 *
 * The layout is the web's; the colours are the app's. The web fills the bar
 * in its link blue, but here blue is kept for the main action, so the fill is
 * ink on the secondary track, as the run-progress `ProgressBar` draws it.
 * The digits are tabular so the line keeps its width as the Exp grows.
 */
export function LevelProgress({ totalExp }: { totalExp: number }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const locale = i18n.language;
  const bar = levelBarOf(totalExp);
  const current = bar.current.toLocaleString(locale);
  const span = bar.span.toLocaleString(locale);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={t("mypage.level.label", { level: bar.level })}
      accessibilityValue={{ min: 0, max: bar.span, now: bar.current }}
      testID="mypage-level"
    >
      <View style={styles.caption}>
        <Text style={[styles.level, { color: colors.foreground }]}>
          {t("mypage.level.label", { level: bar.level })}
        </Text>
        <Text style={[styles.small, { color: colors.mutedForeground }]}>
          {t("mypage.level.progress", { current, next: span })}
        </Text>
      </View>
      <View style={[styles.track, { backgroundColor: colors.secondary }]}>
        <View
          style={[
            styles.fill,
            {
              backgroundColor: colors.foreground,
              width: `${bar.ratio * 100}%`,
            },
          ]}
        />
      </View>
      <Text
        style={[
          styles.small,
          styles.remaining,
          { color: colors.mutedForeground },
        ]}
      >
        {t("mypage.level.remaining", {
          remaining: bar.remaining.toLocaleString(locale),
        })}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // `flex items-center gap-2 mb-1.5`.
  caption: {
    flexDirection: "row",
    alignItems: "baseline",
    flexWrap: "wrap",
    columnGap: spacing.sm,
    marginBottom: 6,
  },
  level: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
  small: {
    fontSize: fontSize.xs,
    fontVariant: ["tabular-nums"],
  },
  // `h-2 rounded-full`.
  track: {
    height: 8,
    borderRadius: borderRadius.full,
    overflow: "hidden",
  },
  fill: {
    height: "100%",
    borderRadius: borderRadius.full,
  },
  remaining: {
    marginTop: spacing.xs,
  },
});
