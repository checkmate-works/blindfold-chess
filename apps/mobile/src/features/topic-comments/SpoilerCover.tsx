import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@react-native-vector-icons/ionicons";
import { useTranslation } from "react-i18next";

import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../theme";

/**
 * What stands in place of a comment that contains a puzzle's solution until
 * the reader taps it. It replaces the text instead of lying over it, as the
 * web's does, so a screen reader cannot read out what is covered.
 */
export function SpoilerCover({
  onReveal,
  testID,
}: {
  readonly onReveal: () => void;
  readonly testID: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onReveal}
      accessibilityRole="button"
      accessibilityLabel={t("topicComments.spoiler.reveal")}
      testID={testID}
      style={({ pressed }) => [
        styles.cover,
        { backgroundColor: colors.muted, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <View style={styles.title}>
        <Ionicons
          name="eye-off-outline"
          size={16}
          color={colors.mutedForeground}
        />
        <Text style={[styles.titleText, { color: colors.mutedForeground }]}>
          {t("topicComments.spoiler.title")}
        </Text>
      </View>
      <Text style={[styles.hint, { color: colors.mutedForeground }]}>
        {t("topicComments.spoiler.hint")}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  cover: {
    minHeight: touchTarget.actionSize,
    alignItems: "center",
    justifyContent: "center",
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
  },
  title: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  titleText: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  hint: {
    fontSize: fontSize.sm,
  },
});
