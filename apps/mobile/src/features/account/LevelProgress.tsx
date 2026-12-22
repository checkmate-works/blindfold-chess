import { levelBarOf } from "@blindfold-chess/features/exp";
import { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { INFO_BUTTON_OVERHANG, InfoButton } from "../../components/InfoButton";

import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../theme";
import { ExpHelpSheet } from "./ExpHelpSheet";

/**
 * The web mypage's level progress under the avatar and name: "Level 5" and
 * "120 / 300 Exp" on one line, the bar, then the Exp left to the next level.
 *
 * The fill is `primary` on the secondary track, as the web's is and as every
 * progress bar in the app is (`ProgressBar`, `ExpGainCard`). The digits are tabular so the line keeps its width as the Exp grows.
 *
 * A "?" at the caption's right end opens `ExpHelpSheet`, how Exp is
 * earned. It sits outside the progress bar's accessible group, which
 * reads the level and the Exp as one element and so would hide a button
 * inside it from screen readers.
 */
export function LevelProgress({ totalExp }: { totalExp: number }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const locale = i18n.language;
  const bar = levelBarOf(totalExp);
  const current = bar.current.toLocaleString(locale);
  const span = bar.span.toLocaleString(locale);
  const [helpOpen, setHelpOpen] = useState(false);

  return (
    <View testID="mypage-level">
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={t("mypage.level.label", { level: bar.level })}
        accessibilityValue={{ min: 0, max: bar.span, now: bar.current }}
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
                backgroundColor: colors.primary,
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
      <View style={styles.help}>
        <InfoButton
          accessibilityLabel={t("expHelp.open")}
          onPress={() => setHelpOpen(true)}
          testID="mypage-exp-help"
        />
      </View>
      <ExpHelpSheet visible={helpOpen} onClose={() => setHelpOpen(false)} />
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
    // Clear of the "?" laid over the caption's right end.
    paddingRight: spacing.xl,
  },
  // Over the caption's right end, the glyph flush with the bar's edge:
  // the button overhangs its glyph by `INFO_BUTTON_OVERHANG` on each side.
  help: {
    position: "absolute",
    top: 0,
    right: -INFO_BUTTON_OVERHANG,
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
