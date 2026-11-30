import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button } from "../../../components";
import { spacing, useTheme } from "../../../theme";
import { ChatBubble } from "./ChatBubble";

type OnboardingWelcomeProps = {
  title: string;
  body: string;
  onDismiss: () => void;
  testID?: string;
};

/**
 * The mentor's word at the top of the tab the onboarding chat ended on (the
 * practice list, the learn tab): a heading, one bubble saying what the tab
 * holds and where to start, and the button that puts it away.
 *
 * @description
 * The block is drawn on the page itself, above the tab's own content, so two
 * things mark where it ends. A 1px rule closes it: without one the bubble
 * ran straight into the filter chips or the first rank heading and read as
 * part of the list. And the button sits at the trailing edge as an outlined
 * button, not as bare text at the leading edge: there it lined up with the
 * mentor's avatar and looked like a caption of the bubble, while the
 * trailing side is where the player's own answers were in the chat they
 * just left, so the reply stays on the side it has been on.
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
      <ChatBubble isSystem text={body} />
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
  title: { fontSize: 20, fontWeight: "600" },
  dismiss: { alignSelf: "flex-end", marginTop: spacing.xs },
});
