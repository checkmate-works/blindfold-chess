import { useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Button, Card, FormError, TextField } from "../../components";
import { supabase } from "../../auth/supabase-client";
import { useLiveRegion } from "../../lib/live-region";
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
  /**
   * Back to the sign-up form, with what was typed there still filled in, to
   * correct the address and register again.
   */
  onChangeEmail: () => void;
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
 * (`otp_expired`), so the screen cannot tell them apart either. That error
 * is the code field's, shown under it; a rate limit or any other failure is
 * the form's `FormError` above the button. Editing the code clears either. "Resend"
 * calls Supabase Auth directly, which applies the project's per-address send
 * interval; the user metadata set at sign-up stays on the user, so the new
 * email carries a code too.
 *
 * The address the code went to stands on a line of its own, larger than the
 * text around it. A mistyped address is the usual reason no code arrives,
 * and nothing else tells the user so: the send succeeds and the email
 * bounces later, out of the app's sight (and an address that is already
 * registered gets no email at all, with the same answer, so that sign-up
 * does not reveal which addresses have accounts). Inside a sentence, a
 * one-letter slip in the part before the @ was easy to read past; on its own
 * line it is what the eye lands on, so the user can spot the slip without a
 * button pointing at it.
 *
 * Everything for "the email has not come" sits in one panel under the
 * Confirm button, headed "Didn't get the email?": the spam-folder hint,
 * "Resend code", and "Change email address" last, as a plain text button.
 * Most users get the code and never need any of it; an outlined "Change
 * email address" right under the address competed with the code field for
 * the first look, and read as a suggestion that the address was wrong.
 * Changing the address goes back to the sign-up form rather than editing it
 * here, because a new address needs a new registration.
 *
 * The confirmation email also offers a link that confirms in the browser and
 * tells the user to sign in from the app afterwards. That confirmation uses
 * the code up, so a user who took the link and came back here cannot finish
 * with the code: the last row ("Confirmed with the email link? Sign in")
 * is their way out, and stays even though most users never need it.
 */
export function SignUpCodeForm({
  email,
  password,
  onSignIn,
  onChangeEmail,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const finishSignIn = useFinishSignIn();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [resending, setResending] = useState(false);
  // `field`: the code field's error, under it; otherwise the form's.
  const [error, setError] = useState<{
    message: string;
    field: boolean;
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const noticeRegion = useLiveRegion(notice);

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
          ? { message: t("account.confirmCode.invalidCode"), field: true }
          : {
              message:
                result.code === "over_request_rate_limit"
                  ? t("account.confirmCode.rateLimited")
                  : t("account.confirmCode.error"),
              field: false,
            },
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
      setError({
        message:
          resendError.code === "over_email_send_rate_limit" ||
          resendError.code === "over_request_rate_limit"
            ? t("account.confirmCode.rateLimited")
            : t("account.confirmCode.error"),
        field: false,
      });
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
        {t("account.confirmCode.description")}
      </Text>
      <Text
        style={[styles.address, { color: colors.foreground }]}
        testID="sign-up-code-address"
      >
        {email}
      </Text>
      <TextField
        label={t("account.confirmCode.codeLabel")}
        value={code}
        onChangeText={(text) => {
          setCode(text.replace(/\D/g, ""));
          setError(null);
        }}
        hint={error?.field ? error.message : undefined}
        error={error?.field === true}
        maxLength={MAX_CODE_LENGTH}
        keyboardType="number-pad"
        textContentType="oneTimeCode"
        autoComplete="one-time-code"
        autoFocus
        returnKeyType="done"
        onSubmitEditing={handleSubmit}
        testID="sign-up-code"
      />
      {error !== null && !error.field && <FormError message={error.message} />}
      {notice && (
        <Text
          {...noticeRegion}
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
      <Card style={styles.helpCard}>
        <Text style={[styles.helpTitle, { color: colors.foreground }]}>
          {t("account.confirmCode.noEmailTitle")}
        </Text>
        <Text style={[styles.small, { color: colors.mutedForeground }]}>
          {t("account.confirmCode.checkSpam")}
        </Text>
        <Button
          title={t("account.confirmCode.resend")}
          variant="outline"
          size="sm"
          icon="refresh"
          onPress={handleResend}
          loading={resending}
          fullWidth
        />
        <Button
          title={t("account.confirmCode.changeEmail")}
          variant="ghost"
          size="sm"
          onPress={onChangeEmail}
        />
      </Card>
      <View style={styles.signInRow}>
        <Text style={[styles.small, { color: colors.mutedForeground }]}>
          {t("account.confirmCode.linkFallback")}
        </Text>
        <Button
          title={t("account.signUp.signIn")}
          variant="ghost"
          size="sm"
          onPress={onSignIn}
        />
      </View>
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
  address: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
  },
  helpCard: {
    gap: spacing.sm,
  },
  helpTitle: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.semibold,
  },
  small: {
    fontSize: fontSize.sm,
  },
  signInRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    flexWrap: "wrap",
  },
});
