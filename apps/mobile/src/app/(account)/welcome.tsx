import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { Trans, useTranslation } from "react-i18next";

import { Button, ExternalTextLink, Screen, TrophyMark } from "../../components";
import { OAuthButtons } from "../../features/account/OAuthButtons";
import { openWebPage } from "../../lib/web-pages";
import { useTheme, fontSize, fontWeight, spacing } from "../../theme";

/**
 * The account offer, "Nicely done!": opened as a signed-out player leaves
 * a finished AI game or a challenge whose score went unrecorded, at most a
 * few times per device (`features/account/sign-up-offer.ts` says when and
 * how often). Under a trophy for the run just played, the screen says what an account would have done with the run
 * just played — Exp and level for a game (`from=game`), the recorded
 * challenge, rank and level for a challenge — and that it is the same
 * account on the web, then the one-tap providers, email, and "later".
 *
 * There is no sign-in link: the offer goes only to a player who is signed
 * out on this device after playing, who is most likely new, and one with
 * an account still reaches sign-in from the sign-up screen and from
 * settings. The words for the web app in that line are a link that
 * opens it in the system browser, so "the web" is somewhere the player can
 * go and look rather than a bare mention. The external mark after the
 * words says that the tap leaves the app.
 *
 * It does not promise to keep the run just played: AI games stay on the
 * device either way, and a signed-out challenge is graded on the device,
 * so the server has nothing it could record for it.
 */
export default function WelcomeScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const navigation = useNavigation();
  const { colors } = useTheme();
  const { from } = useLocalSearchParams<{ from?: string }>();

  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <TrophyMark size={HEADER_ICON_SIZE} />
          <Text style={[styles.title, { color: colors.foreground }]}>
            {t("account.welcome.heading")}
          </Text>
          <Text style={[styles.body, { color: colors.mutedForeground }]}>
            <Trans
              i18nKey={
                from === "game"
                  ? "account.welcome.bodyGame"
                  : "account.welcome.body"
              }
              components={{
                web: (
                  <ExternalTextLink
                    fontSize={fontSize.md}
                    onPress={() => openWebPage("", i18n.language)}
                  />
                ),
              }}
            />
          </Text>
        </View>
        <OAuthButtons mode="signUp" />
        <Button
          title={t("account.welcome.signUpWithEmail")}
          variant="outline"
          size="lg"
          fullWidth
          onPress={() => router.push("/sign-up")}
        />
        <Button
          title={t("account.welcome.later")}
          variant="ghost"
          size="sm"
          onPress={() => navigation.getParent()?.goBack()}
        />
      </ScrollView>
    </Screen>
  );
}

/** The trophy's size: large enough to stand as the screen's picture. */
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
