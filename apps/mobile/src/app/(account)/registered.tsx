import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button, CelebrationMark, Screen } from "../../components";
import { useTheme, fontSize, fontWeight, spacing } from "../../theme";

/**
 * The end of registration: username setup lands here once the server has
 * taken the name, instead of closing the account modal.
 *
 * Closing straight away left the player on whatever was underneath with
 * nothing said: the modal slid off the practice list or mypage, and the
 * only sign that the account now existed was its absence. Worse, the next
 * thing on screen was whatever that screen had to say for itself, so a
 * notice about something done before signing up read as the outcome of
 * signing up. This screen is the outcome: a party popper, what having the
 * account changes, and one button that closes the modal. The username is
 * not repeated here: the player typed it on the screen just before.
 *
 * What it promises is what `welcome` offered, now in the present tense. It
 * says nothing about the run played before registering, for the reason
 * `welcome` does not: that run was graded on the device and was never sent.
 */
export default function RegisteredScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { colors } = useTheme();

  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <CelebrationMark size={HEADER_ICON_SIZE} />
          <Text
            style={[styles.title, { color: colors.foreground }]}
            accessibilityRole="header"
          >
            {t("account.registered.heading")}
          </Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            {t("account.registered.body")}
          </Text>
        </View>
        <Button
          title={t("account.registered.done")}
          size="lg"
          fullWidth
          onPress={() => navigation.getParent()?.goBack()}
          testID="registered-done"
        />
      </ScrollView>
    </Screen>
  );
}

/** The party popper's size: large enough to stand as the screen's picture. */
const HEADER_ICON_SIZE = 72;

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  header: {
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    textAlign: "center",
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: 22,
    textAlign: "center",
  },
});
