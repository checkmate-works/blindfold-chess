import { Image, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../../../components";
import { spacing, useTheme } from "../../../theme";
import { MENTOR } from "../constants/mentor";

type OnboardingWelcomeProps = {
  title: string;
  body: string;
  onDismiss: () => void;
  testID?: string;
};

/**
 * The mentor's word at the top of the tab the onboarding ended on (the
 * practice list, the learn tab): a heading, one bubble from the mentor
 * saying what the tab holds and where to start, and the button that puts
 * it away.
 *
 * @description
 * The mentor's avatar is the face of the onboarding, so the bubble keeps it:
 * a bare paragraph under the heading read as the tab's own description and
 * lost the thread from the introduction the player just left.
 *
 * The block is drawn on the page itself, above the tab's own content, so two
 * things mark where it ends. A 1px rule closes it: without one the bubble
 * ran straight into the filter chips or the first rank heading and read as
 * part of the list. And the button sits at the trailing edge as an outlined
 * button, not as bare text at the leading edge, where it lined up with the
 * avatar and looked like a caption of the bubble.
 */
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
      <View style={styles.mentorRow}>
        <Image
          source={MENTOR.avatar}
          accessibilityIgnoresInvertColors
          style={[styles.avatar, { backgroundColor: colors.muted }]}
        />
        <View style={[styles.bubble, { backgroundColor: colors.secondary }]}>
          <Text style={[styles.body, { color: colors.foreground }]}>
            {body}
          </Text>
        </View>
      </View>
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
  mentorRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: spacing.sm,
    marginVertical: spacing.sm,
  },
  avatar: { width: 40, height: 40, borderRadius: 20 },
  bubble: {
    flex: 1,
    padding: 12,
    borderRadius: 16,
    borderTopLeftRadius: 4,
  },
  body: { fontSize: 16, lineHeight: 22 },
  title: { fontSize: 20, fontWeight: "600" },
  dismiss: { alignSelf: "flex-end", marginTop: spacing.xs },
});
