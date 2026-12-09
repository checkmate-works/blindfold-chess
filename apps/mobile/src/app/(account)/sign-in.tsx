import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { TextInputInstance } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  Button,
  EXTERNAL_LINK_ICON,
  FormError,
  Screen,
  TextField,
} from "../../components";
import { supabase } from "../../auth/supabase-client";
import {
  OAuthButtons,
  OAuthDivider,
} from "../../features/account/OAuthButtons";
import { useFinishSignIn } from "../../features/account/use-finish-sign-in";
import { openWebPage } from "../../lib/web-pages";
import { useTheme, spacing } from "../../theme";

/**
 * Sign-in: the one-tap providers this build offers, then email (the web's
 * `/sign-in`), straight against Supabase Auth. After signing in, an account without a username goes on to choose one;
 * otherwise the modal closes. Password reset happens on the web.
 *
 * "Sign up" takes the address typed so far along, so someone who tried to
 * sign in before having an account does not type it twice.
 *
 * A failed sign-in is the form's `FormError` above the button, not an
 * error on a field: Supabase answers a wrong address and a wrong password
 * alike, so the screen cannot say which field is wrong (and should not,
 * or it would tell which addresses have accounts). Editing either field
 * clears it.
 */
export default function SignInScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const finishSignIn = useFinishSignIn();
  const { colors } = useTheme();
  const passwordRef = useRef<TextInputInstance>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async () => {
    if (!supabase || busy || !email.trim() || !password) return;
    setBusy(true);
    setError(null);
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });
    if (signInError) {
      setBusy(false);
      setError(
        signInError.code === "over_request_rate_limit"
          ? t("account.signIn.rateLimited")
          : t("account.signIn.emailSignInError"),
      );
      return;
    }
    await finishSignIn();
    setBusy(false);
  };

  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <OAuthButtons mode="signIn" />
        <OAuthDivider />
        <TextField
          label={t("account.signIn.emailLabel")}
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            setError(null);
          }}
          placeholder={t("account.signIn.emailPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          testID="sign-in-email"
        />
        <TextField
          label={t("account.signIn.passwordLabel")}
          ref={passwordRef}
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            setError(null);
          }}
          placeholder={t("account.signIn.passwordPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
          testID="sign-in-password"
        />
        {error !== null && <FormError message={error} />}
        <Button
          title={t("account.signIn.emailSignIn")}
          onPress={handleSubmit}
          loading={busy}
          disabled={!email.trim() || !password}
          size="lg"
          fullWidth
        />
        <Button
          title={t("account.signIn.forgotPassword")}
          icon={EXTERNAL_LINK_ICON}
          variant="ghost"
          size="sm"
          onPress={() => openWebPage("/forgot-password", i18n.language)}
        />
        <View style={styles.switchRow}>
          <Text style={{ color: colors.mutedForeground }}>
            {t("account.signIn.noAccount")}
          </Text>
          <Button
            title={t("account.signIn.signUp")}
            variant="ghost"
            size="sm"
            onPress={() =>
              router.push(
                email.trim()
                  ? { pathname: "/sign-up", params: { email: email.trim() } }
                  : "/sign-up",
              )
            }
          />
        </View>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
  },
});
