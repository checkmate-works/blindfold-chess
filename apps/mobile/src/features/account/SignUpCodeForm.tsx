import { useState } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useTranslation } from "react-i18next";

import { Button, TextField } from "../../components";
import { supabase } from "../../auth/supabase-client";
import { useTheme, fontSize, fontWeight, spacing } from "../../theme";
import { confirmSignUpCode } from "./sign-up-confirmation";
import { useFinishSignIn } from "./use-finish-sign-in";

/**
 * The longest code accepted. The code's length is the Supabase project's
 * "Email OTP length" (6 by default, up to 10), which the app cannot read, so
 * the field takes any length up to the maximum and leaves the check to
 * `verifyOtp`.
 */
const MAX_CODE_LENGTH = 10;

type Props = {
  email: string;
  /**
   * The password typed on the sign-up screen, set again once the code is
   * confirmed (`confirmSignUpCode`).
   */
  password: string;
  /** Leaves for sign-in, for a user who confirmed with the email's link. */
  onSignIn: () => void;
};

/**
 * The second step of email sign-up: the code from the confirmation email.
 * `verifyOtp` confirms the address and returns the session in the same call,
 * so a correct code ends sign-up signed in — on to username setup, like any
 * first sign-in — without the browser.
 *
 * Right after the code is accepted, `confirmSignUpCode` makes the password
 * typed on the sign-up screen the account's password: the Auth server keeps
 * the first registration's password when an unconfirmed address is
 * registered again, and the app's confirmation reaches Supabase without
 * passing the web server, which checks the registering browser instead. A
 * password that still fails to save after a retry does not hold the user
 * here: the code is used up, so the form carries on signed in.
 *
 * Supabase answers a wrong code and an expired one with the same error
 * (`otp_expired`), so the screen cannot tell them apart either. "Resend"
 * calls Supabase Auth directly, which applies the project's per-address send
 * interval; the user metadata set at sign-up stays on the user, so the new
 * email carries a code too.
 */
export function SignUpCodeForm({ email, password, onSignIn }: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const finishSignIn = useFinishSignIn();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleSubmit = async () => {
    const token = code.trim();
    if (!supabase || busy || !token) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    const result = await confirmSignUpCode(supabase.auth, {
      email,
      token,
      password,
    });
    if (!result.ok) {
      setBusy(false);
      setError(
        result.code === "otp_expired"
          ? t("account.confirmCode.invalidCode")
          : result.code === "over_request_rate_limit"
            ? t("account.confirmCode.rateLimited")
            : t("account.confirmCode.error"),
      );
      return;
    }
    await finishSignIn();
    setBusy(false);
  };

  const handleResend = async () => {
    if (!supabase || resending) return;
    setResending(true);
    setError(null);
    setNotice(null);
    const { error: resendError } = await supabase.auth.resend({
      type: "signup",
      email,
    });
    setResending(false);
    if (resendError) {
      setError(
        resendError.code === "over_email_send_rate_limit" ||
          resendError.code === "over_request_rate_limit"
          ? t("account.confirmCode.rateLimited")
          : t("account.confirmCode.error"),
      );
      return;
    }
    setCode("");
    setNotice(t("account.confirmCode.resent"));
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      automaticallyAdjustKeyboardInsets
      keyboardDismissMode="on-drag"
    >
      <Text style={[styles.title, { color: colors.foreground }]}>
        {t("account.confirmCode.title")}
      </Text>
      <Text style={[styles.body, { color: colors.foreground }]}>
        {t("account.confirmCode.description", { email })}
      </Text>
      <Text style={[styles.body, { color: colors.mutedForeground }]}>
        {t("account.confirmCode.checkSpam")}
      </Text>
      <TextField
        label={t("account.confirmCode.codeLabel")}
        value={code}
        onChangeText={(text) => setCode(text.replace(/\D/g, ""))}
        maxLength={MAX_CODE_LENGTH}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        autoFocus
        returnKeyType="done"
        onSubmitEditing={handleSubmit}
        testID="sign-up-code"
      />
      {error && (
        <Text
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.small, { color: colors.destructive }]}
        >
          {error}
        </Text>
      )}
      {notice && (
        <Text
          accessibilityLiveRegion="polite"
          style={[styles.small, { color: colors.mutedForeground }]}
        >
          {notice}
        </Text>
      )}
      <Button
        title={t("account.confirmCode.submit")}
        onPress={handleSubmit}
        loading={busy}
        disabled={!code.trim()}
        size="lg"
        fullWidth
      />
      <Button
        title={t("account.confirmCode.resend")}
        variant="ghost"
        size="sm"
        onPress={handleResend}
        loading={resending}
      />
      <Text
        style={[styles.small, styles.center, { color: colors.mutedForeground }]}
      >
        {t("account.confirmCode.linkFallback")}
      </Text>
      <Button
        title={t("account.signUp.signIn")}
        variant="ghost"
        size="sm"
        onPress={onSignIn}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.lg,
    gap: spacing.md,
  },
  title: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
  },
  body: {
    fontSize: fontSize.md,
    lineHeight: 24,
  },
  small: {
    fontSize: fontSize.sm,
  },
  center: {
    textAlign: "center",
  },
});
