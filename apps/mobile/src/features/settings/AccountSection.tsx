import { Alert } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListIcon, ListRow, ListSection } from "../../components";
import { useAccountRecovery } from "../../auth/use-account-recovery";
import { refreshAccount, signOut, useAuth } from "../../auth/use-auth";
import { postScreenNotice } from "../../navigation/screen-notice";

/**
 * The account block of the settings tab. Signing in is optional: every
 * practice works signed out; an account records challenge results on the
 * server (the web's leaderboard and EXP) and shows the user's own ranks.
 * Hidden in a build with no backend.
 *
 * It is also, with mypage, where a failed account load (`/me`, offline or
 * 503 at launch) recovers. Nothing else asks for the account again until the
 * user changes, so without a retry here the account stays missing — the
 * progress card and the way to set a username out of reach — or stays the
 * device's copy from the last launch, until the next cold start. Until `/me`
 * has answered in this run, every focus retries (`useAccountRecovery`). The
 * device's copy keeps its username on the row meanwhile; with no account at
 * all the row reads "loading" — or "tap to retry" after a failure — instead
 * of a blank value.
 */
export function AccountSection() {
  const { t } = useTranslation();
  const router = useRouter();
  const auth = useAuth();

  useAccountRecovery();

  if (auth.status === "unavailable" || auth.status === "loading") return null;

  if (auth.status === "signedOut") {
    return (
      <ListSection
        title={t("settings.account.title")}
        footer={t("settings.account.signedOutNote")}
      >
        <ListRow
          leading={<ListIcon ionicon="person-circle-outline" />}
          title={t("settings.account.signIn")}
          onPress={() => router.push("/sign-in")}
          testID="settings-sign-in"
        />
      </ListSection>
    );
  }

  const username = auth.account?.username;
  return (
    <ListSection title={t("settings.account.title")}>
      <ListRow title={t("settings.account.email")} value={auth.email} />
      {auth.account === undefined ? (
        <ListRow
          title={t("settings.account.username")}
          value={
            auth.accountError
              ? t("settings.account.retry")
              : t("settings.account.loading")
          }
          onPress={() => void refreshAccount()}
        />
      ) : username === null ? (
        <ListRow
          title={t("settings.account.username")}
          value={t("settings.account.setUsername")}
          onPress={() => router.push("/setup-username")}
        />
      ) : (
        <ListRow title={t("settings.account.username")} value={username} />
      )}
      <ListRow
        title={t("settings.account.signOut")}
        accessory="none"
        onPress={() =>
          Alert.alert(t("settings.account.signOutConfirm"), undefined, [
            { text: t("common.cancel"), style: "cancel" },
            {
              // Not destructive: signing out removes no data, and the
              // account signs back in.
              text: t("settings.account.signOut"),
              onPress: () =>
                void signOut()
                  .then(() => postScreenNotice({ kind: "signedOut" }))
                  .catch(() =>
                    Alert.alert(t("settings.account.signOutFailed")),
                  ),
            },
          ])
        }
      />
      {/*
       * App Store Guideline 5.1.1(v): an app that lets users create an
       * account must also let them delete it from within the app. The
       * deletion runs in the app (`delete-account.tsx`) rather than on the
       * web page: the browser does not share the app's session, and an
       * account made with Sign in with Apple cannot sign in on the web.
       */}
      <ListRow
        title={t("settings.account.deleteAccount")}
        onPress={() => router.push("/delete-account")}
        testID="settings-delete-account"
      />
    </ListSection>
  );
}
