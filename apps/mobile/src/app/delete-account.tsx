import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { usePreventRemove, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button, ListRow, ListSection, TabScrollView } from "../components";
import { deleteOwnAccount } from "../auth/account";
import { signOut, useAuth } from "../auth/use-auth";
import { clearPushRegistration } from "../features/streak/push-registration-store";
import { postScreenNotice } from "../navigation/screen-notice";
import { fontSize, spacing, useTheme } from "../theme";

/** The consequences listed before the button, in display order. */
const CONSEQUENCES = [
  "personalData",
  "usernameLocked",
  "subscription",
  "canReregister",
] as const;

/**
 * A failure's code → `deleteAccount.errors.*`; anything else is `generic`.
 *
 * Only `notDeleted` says the account still exists: the server sends those two
 * codes before it deletes anything. `generic` covers the failures where
 * nobody knows (a 503, an unreadable answer), so it must not claim either way.
 */
const ERROR_KEYS: Record<string, string> = {
  offline: "offline",
  banned: "banned",
  rateLimited: "rateLimited",
  failed_to_cancel_subscription: "notDeleted",
  failed_to_delete_auth_user: "notDeleted",
};

/**
 * Deleting the account (the web's `/mypage/delete-account`), done in the
 * app itself: which account, what deleting it does, then one destructive
 * button behind a system confirmation.
 *
 * @description
 * App Store Guideline 5.1.1(v) asks that an account made in the app can be
 * deleted from the app. Sending the user to the web page did not meet that
 * in practice: the browser does not share the app's session, so the user
 * had to sign in again there, and an account made with Sign in with Apple
 * (offered only by the native sheet) had no way to sign in on the web at
 * all. The server runs the web's own deletion (`DELETE /account`).
 *
 * Pushed on the root stack from the settings' account section. On success
 * the stored session is dropped (the server has already invalidated the
 * user) and the screen goes back to settings, whose account section now
 * offers sign-in and whose snackbar says the account was deleted
 * (`screen-notice.ts`). A `signedOut` refusal ends the same way, with a
 * notice that the account is most likely gone already. On other failures the
 * reason shows above the button; it says the account still exists only when
 * the server said so (`ERROR_KEYS`).
 * The screen cannot be left while the request is out (`usePreventRemove`).
 */
export default function DeleteAccountScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // While the request is out, the header's back, the swipe back and
  // Android's back button are all held. Otherwise the player could already
  // be back on settings when the answer arrives, and the success path's
  // `router.back()` would then pop settings too, landing on mypage.
  const allowLeaving = usePreventRemove(busy);

  /** Ends the request and goes back to settings, this screen's opener. */
  const leave = () => {
    setBusy(false);
    allowLeaving();
    router.back();
  };

  const runDeletion = async () => {
    setBusy(true);
    setError(null);
    const code = await deleteOwnAccount();
    if (code === "signedOut") {
      // The server refused the session even after a refresh. The likeliest
      // reason is that an earlier attempt did delete the account and only
      // its answer was lost (a timeout, the connection dropping), which
      // leaves this device signed in to an account that no longer exists.
      // Asking to sign in again and retry would then lead nowhere, so the
      // stored session is dropped as on success, and the notice says the
      // account is probably gone.
      await clearPushRegistration();
      await signOut();
      postScreenNotice({ kind: "accountSignedOut" });
      leave();
      return;
    }
    if (code !== null) {
      setBusy(false);
      // deleteAccount.errors.{offline,banned,rateLimited,notDeleted,generic}
      setError(t(`deleteAccount.errors.${ERROR_KEYS[code] ?? "generic"}`));
      return;
    }
    // The server has removed this account and its push registrations.
    await clearPushRegistration();
    await signOut();
    postScreenNotice({ kind: "accountDeleted" });
    leave();
  };

  const handlePress = () => {
    Alert.alert(
      t("deleteAccount.confirmTitle"),
      t("deleteAccount.confirmMessage"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("deleteAccount.confirmOk"),
          style: "destructive",
          onPress: () => void runDeletion(),
        },
      ],
    );
  };

  const signedIn = auth.status === "signedIn";
  const username = auth.account?.username;

  return (
    <TabScrollView>
      {signedIn && (
        <ListSection title={t("deleteAccount.accountTitle")}>
          <ListRow title={t("settings.account.email")} value={auth.email} />
          {username ? (
            <ListRow title={t("settings.account.username")} value={username} />
          ) : null}
        </ListSection>
      )}
      <ListSection title={t("deleteAccount.consequencesTitle")}>
        <View style={styles.consequences}>
          <Text style={[styles.warning, { color: colors.foreground }]}>
            {t("deleteAccount.warning")}
          </Text>
          {CONSEQUENCES.map((key) => (
            <View key={key} style={styles.item}>
              <Text style={[styles.bullet, { color: colors.mutedForeground }]}>
                •
              </Text>
              <Text
                style={[styles.itemText, { color: colors.mutedForeground }]}
              >
                {/* deleteAccount.consequences.{personalData,usernameLocked,subscription,canReregister} */}
                {t(`deleteAccount.consequences.${key}`)}
              </Text>
            </View>
          ))}
        </View>
      </ListSection>
      <View style={styles.action}>
        {error !== null && (
          <Text
            style={[styles.error, { color: colors.destructive }]}
            accessibilityLiveRegion="polite"
          >
            {error}
          </Text>
        )}
        <Button
          title={t("deleteAccount.submit")}
          onPress={handlePress}
          variant="destructive"
          size="lg"
          fullWidth
          loading={busy}
          disabled={!signedIn}
          testID="delete-account-submit"
        />
      </View>
    </TabScrollView>
  );
}

const styles = StyleSheet.create({
  consequences: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    gap: spacing.sm,
  },
  warning: {
    fontSize: fontSize.md,
    fontWeight: "600",
  },
  item: {
    flexDirection: "row",
    gap: spacing.sm,
  },
  bullet: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  itemText: {
    flex: 1,
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  action: {
    paddingTop: spacing.sm,
    gap: spacing.md,
  },
  error: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
