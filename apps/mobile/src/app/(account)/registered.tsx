import { Image, ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button } from "../../components";
import { useAuth } from "../../auth/use-auth";
import { MENTOR } from "../../features/onboarding/constants/mentor";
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
 * signing up. This screen is the outcome: the name the account got, what
 * having it changes, and one button that closes the modal.
 *
 * What it promises is what `welcome` offered, now in the present tense. It
 * says nothing about the run played before registering, for the reason
 * `welcome` does not: that run was graded on the device and was never sent.
 *
 * The username is read from the account `setup-username` reloaded before
 * coming here; the line is left out if it is somehow not there, rather than
 * holding the screen back for it.
 */
export default function RegisteredScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { account } = useAuth();
  const username = account?.username;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.mentor}>
        <Image
          source={MENTOR.avatar}
          style={[styles.avatar, { backgroundColor: colors.muted }]}
        />
        <Text
          style={[styles.title, { color: colors.foreground }]}
          accessibilityRole="header"
        >
          {t("account.registered.heading")}
        </Text>
        {username ? (
          <Text
            style={[styles.username, { color: colors.foreground }]}
            testID="registered-username"
          >
            {username}
          </Text>
        ) : null}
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
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  mentor: {
    alignItems: "center",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  avatar: {
    width: 72,
    height: 72,
    borderRadius: 36,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
    textAlign: "center",
  },
  username: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
    textAlign: "center",
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: 22,
    textAlign: "center",
  },
});
