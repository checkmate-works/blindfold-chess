import { useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import type { TextInputInstance } from "react-native";
import { useLocalSearchParams, useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
// The app does not check the length itself (the server rejects a short
// password with `password:tooShort`); it only fills `{{minLength}}` in the
// placeholder and that error.
import {
  MIN_PASSWORD_LENGTH,
  suggestEmailDomain,
} from "@blindfold-chess/features/account";

import { Button, FormError, Screen, TextField } from "../../components";
import { callMobileApi, errorCodeOf } from "../../auth/api-client";
import {
  OAuthButtons,
  OAuthDivider,
} from "../../features/account/OAuthButtons";
import { SignUpCodeForm } from "../../features/account/SignUpCodeForm";
import {
  PASSWORD_MISMATCH,
  signUpErrorOf,
  type SignUpError,
} from "../../features/account/sign-up-error";
import { useTheme, spacing } from "../../theme";

/**
 * Sign-up. The one-tap providers come first: they finish inside the app,
 * where email sign-up sends the user to their mailbox and back.
 *
 * Email sign-up (the web's `/sign-up`), through the mobile API so the web's
 * rate limit and password rules apply. Afterwards the screen asks for the
 * code from the confirmation email (`SignUpCodeForm`), which signs the user
 * in without leaving the app. The web instead asks the user to open the
 * email's link; a phone's mail app would open that link in the browser,
 * whose session the app does not share. The code screen's "Change email
 * address" comes back here with the form as it was left, so only the
 * address needs fixing before registering again.
 *
 * "Sign in" goes back when sign-up was pushed from sign-in. Opened any other
 * way — first in the account modal from the home tab's card, or pushed from
 * mypage's — going back would close the modal or land on mypage, so it
 * replaces this screen with sign-in instead.
 *
 * A domain that looks like a slip on a large mail provider's (`gnail.com`)
 * gets "Did you mean …?" under the field, with a button that puts the
 * corrected address in. It appears when the field is left, not while
 * typing, where `gmail.co` is only half of `gmail.com`. Submitting an
 * address whose suggestion was never shown shows it first instead of
 * sending; once shown, the user may keep the address as typed (a rare real
 * domain can be one letter from a provider's), and the next tap sends it.
 *
 * A failure about one field is shown under that field, which gets the
 * focus: a password the server's rules reject under the password, two
 * passwords that differ under the confirmation. One no field owns (a rate
 * limit, any other failure) is the form's `FormError` above the button.
 * Editing a field clears the error, since the user is acting on it.
 */
export default function SignUpScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const passwordRef = useRef<TextInputInstance>(null);
  const confirmRef = useRef<TextInputInstance>(null);
  // Sign-in's "Sign up" passes the address typed there; it only fills the
  // field to start with, and stays editable.
  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(
    typeof params.email === "string" ? params.email : "",
  );
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<SignUpError | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [suggestion, setSuggestion] = useState<string | null>(null);
  // The address the suggestion was last worked out for, so submitting shows
  // an unseen suggestion once and then lets the address through as typed.
  const [suggestedFor, setSuggestedFor] = useState<string | null>(null);
  const state = useNavigation().getState();
  const cameFromSignIn =
    state !== undefined && state.routes[state.index - 1]?.name === "sign-in";
  const toSignIn = () =>
    cameFromSignIn ? router.back() : router.replace("/sign-in");

  /** Shows the suggestion for the current address; `true` if there is one. */
  const showSuggestion = () => {
    const address = email.trim();
    const suggested = suggestEmailDomain(address);
    setSuggestion(suggested);
    setSuggestedFor(address);
    return suggested !== null;
  };

  /** Shows `failure`, focusing the field it is about. */
  const fail = (failure: SignUpError) => {
    setError(failure);
    if (failure.field === "password") passwordRef.current?.focus();
    if (failure.field === "confirm") confirmRef.current?.focus();
  };
  // The message of `error`, where it is shown. The keys it can hold are
  // listed on `signUpErrorOf` and `PASSWORD_MISMATCH`.
  const errorMessage = (field: SignUpError["field"]) =>
    error?.field === field
      ? t(error.key, { minLength: MIN_PASSWORD_LENGTH })
      : null;
  const passwordError = errorMessage("password");
  const confirmError = errorMessage("confirm");
  const formError = errorMessage(null);

  const handleSubmit = async () => {
    if (busy || !email.trim() || !password || !confirm) return;
    if (suggestedFor !== email.trim() && showSuggestion()) return;
    if (password !== confirm) {
      fail(PASSWORD_MISMATCH);
      return;
    }
    const address = email.trim();
    setBusy(true);
    setError(null);
    const response = await callMobileApi("/sign-up", {
      method: "POST",
      body: { email: address, password },
      anonymous: true,
    });
    setBusy(false);
    if (typeof response !== "string" && response.ok) {
      setSentTo(address);
      return;
    }
    const code =
      typeof response === "string" ? response : await errorCodeOf(response);
    fail(signUpErrorOf(code));
  };

  if (sentTo !== null) {
    return (
      <SignUpCodeForm
        email={sentTo}
        password={password}
        onSignIn={toSignIn}
        onChangeEmail={() => setSentTo(null)}
      />
    );
  }

  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        automaticallyAdjustKeyboardInsets
        keyboardDismissMode="on-drag"
      >
        <OAuthButtons mode="signUp" />
        <OAuthDivider />
        <TextField
          label={t("account.signUp.emailLabel")}
          value={email}
          onChangeText={(text) => {
            setEmail(text);
            setSuggestion(null);
            setError(null);
          }}
          onBlur={showSuggestion}
          hint={
            suggestion
              ? t("account.signUp.emailSuggestion", { email: suggestion })
              : undefined
          }
          hintAction={
            suggestion
              ? {
                  title: t("account.signUp.useEmailSuggestion", {
                    domain: suggestion.slice(suggestion.lastIndexOf("@") + 1),
                  }),
                  onPress: () => {
                    setEmail(suggestion);
                    setSuggestion(null);
                    setSuggestedFor(suggestion);
                  },
                }
              : undefined
          }
          placeholder={t("account.signUp.emailPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
        />
        <TextField
          label={t("account.signUp.passwordLabel")}
          ref={passwordRef}
          value={password}
          onChangeText={(text) => {
            setPassword(text);
            setError(null);
          }}
          hint={passwordError ?? undefined}
          error={passwordError !== null}
          placeholder={t("account.signUp.passwordPlaceholder", {
            minLength: MIN_PASSWORD_LENGTH,
          })}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => confirmRef.current?.focus()}
        />
        <TextField
          label={t("account.signUp.confirmPasswordLabel")}
          ref={confirmRef}
          value={confirm}
          onChangeText={(text) => {
            setConfirm(text);
            setError(null);
          }}
          hint={confirmError ?? undefined}
          error={confirmError !== null}
          placeholder={t("account.signUp.confirmPasswordPlaceholder")}
          autoCapitalize="none"
          autoCorrect={false}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
          returnKeyType="done"
          onSubmitEditing={handleSubmit}
        />
        {formError !== null && <FormError message={formError} />}
        <Button
          title={t("account.signUp.emailSignUp")}
          onPress={handleSubmit}
          loading={busy}
          disabled={!email.trim() || !password || !confirm}
          size="lg"
          fullWidth
        />
        <View style={styles.switchRow}>
          <Text style={{ color: colors.mutedForeground }}>
            {t("account.signUp.alreadyHaveAccount")}
          </Text>
          <Button
            title={t("account.signUp.signIn")}
            variant="ghost"
            size="sm"
            onPress={toSignIn}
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
