import { StreakIcon } from "@blindfold-chess/icons";
import type { StyleProp, TextStyle, ViewStyle } from "react-native";
import { StyleSheet, Text, View } from "react-native";

import { spacing, useTheme } from "../../theme";

/** The flame's size beside the streak's small grey text (13–14pt). */
export const STREAK_ICON_SIZE = 14;

/**
 * The flame `StreakIcon` in the theme's flame colours, for a line that
 * names the streak (連続練習日数); the words beside it stay the streak's
 * quiet grey. A screen reader skips it: the words already say "streak".
 */
export function StreakFlame() {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <StreakIcon
        size={STREAK_ICON_SIZE}
        color={colors.streakFlame}
        coreColor={colors.streakFlameCore}
      />
    </View>
  );
}

/**
 * The streak's words led by its flame, in one row: "🔥 3-day streak" with
 * the app's own drawing of the flame rather than the emoji, so it looks the
 * same on every device and as on the web.
 *
 * `style` places the row in its parent (an auto margin, a shrink);
 * `textStyle` sizes the words. `testID` is on the words.
 */
export function StreakLabel({
  text,
  style,
  textStyle,
  testID,
}: {
  text: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, style]}>
      <StreakFlame />
      <Text
        style={[styles.text, { color: colors.mutedForeground }, textStyle]}
        testID={testID}
      >
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  text: {
    flexShrink: 1,
  },
});
