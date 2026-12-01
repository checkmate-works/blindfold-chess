import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../../../components";
import { spacing, useTheme } from "../../../theme";

type OnboardingWelcomeProps = {
  title: string;
  body: string;
  onDismiss: () => void;
  testID?: string;
};

/** A dismissible introduction above the practice catalogue. */
export function OnboardingWelcome({
  title,
  body,
  onDismiss,
  testID,
}: OnboardingWelcomeProps) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View
      testID={testID}
      style={[styles.welcome, { borderBottomColor: colors.panelBorder }]}
    >
      <Text
        accessibilityRole="header"
        style={[styles.title, { color: colors.foreground }]}
      >
        {title}
      </Text>
      <Text style={[styles.body, { color: colors.mutedForeground }]}>
        {body}
      </Text>
      <Button
        title={t("onboarding.gotIt")}
        onPress={onDismiss}
        variant="outline"
        size="sm"
        style={styles.dismiss}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  welcome: {
    marginBottom: spacing.md,
    paddingBottom: spacing.md,
    // A full 1px, as around a panel: a hairline vanishes on white on some
    // devices.
    borderBottomWidth: 1,
  },
  body: { fontSize: 16, lineHeight: 24, marginVertical: spacing.sm },
  title: { fontSize: 20, fontWeight: "600" },
  dismiss: { alignSelf: "flex-end", marginTop: spacing.xs },
});
