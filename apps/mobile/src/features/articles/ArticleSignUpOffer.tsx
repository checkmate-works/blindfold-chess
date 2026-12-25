import { useRouter } from "expo-router";
import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button, Card } from "../../components";
import { useAuth } from "../../auth/use-auth";
import { fontSize, spacing, useTheme } from "../../theme";

/**
 * What stands in place of a member article for a reader who may not be
 * sent it: signing up (or in) when signed out, choosing a username when
 * signed in without one. Articles written by members are shown to members
 * only, who can report one and block its author; the words say that the
 * account is what opens it. The buttons are the account offer's own.
 */
export function ArticleSignUpOffer() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const needsUsername = useAuth().status === "signedIn";

  return (
    <Card style={styles.offer}>
      <Text
        style={[styles.message, { color: colors.foreground }]}
        testID="article-sign-up-offer"
      >
        {needsUsername
          ? t("articles.member.usernameMessage")
          : t("articles.member.signUpMessage")}
      </Text>
      <View style={styles.actions}>
        {needsUsername ? (
          <Button
            title={t("recordCta.usernameButton")}
            size="lg"
            fullWidth
            onPress={() => router.push("/setup-username")}
            testID="article-username-cta"
          />
        ) : (
          <>
            <Button
              title={t("recordCta.signUpButton")}
              size="lg"
              fullWidth
              onPress={() => router.push("/sign-up")}
              testID="article-sign-up-cta"
            />
            <Button
              title={t("recordCta.signIn")}
              variant="ghost"
              size="sm"
              onPress={() => router.push("/sign-in")}
              testID="article-sign-in-cta"
            />
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  offer: {
    gap: spacing.md,
  },
  message: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  actions: {
    gap: spacing.sm,
    alignItems: "center",
  },
});
