import { useMemo } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../auth/use-auth";
import { Screen } from "../../../components";
import { ModerationSnackbar } from "../../../features/moderation";
import {
  SharedGamesRows,
  SharedGamesSignUpOffer,
} from "../../../features/shared-games/SharedGamesList";
import {
  useSharedGames,
  type SharedGamesSource,
} from "../../../features/shared-games/use-shared-games";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * Member's published games (メンバーの公開対局): every game one member
 * published, newest first, a page of 20 at a time, each opening its page.
 * Pushed on the root stack as `/members/<username>/games` from "See all"
 * under the newest three on the member's profile.
 *
 * @description
 * A screen of its own, where the web has a tab with a count: the app's
 * profile is one short page, and a full list on it would push the rank and
 * the bio out of sight. The rows are the shared games list's without the
 * author, who is the same on every one and whose profile is the screen
 * underneath.
 *
 * What the server sends is what the shared games list would show the viewer
 * of this member (`shared-games-api.ts`), so the same rule holds: signed-in
 * members with a username only. Report and Block are on the game's page, not
 * on its row (`SharedGameRow`). Blocking the author there closes the page
 * and leaves the notice, with its Undo, to this screen's
 * `ModerationSnackbar`; the list, read again on the way back, is answered
 * "not found" and reads "not available", as for every member the viewer may
 * not be shown, never why. Undo has the list read again, which brings the
 * games back.
 */
export default function MemberGamesScreen() {
  const { username = "" } = useLocalSearchParams<{ username: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember =
    auth.status === "signedIn" && typeof auth.account?.username === "string";
  const source = useMemo<SharedGamesSource>(
    () => ({ kind: "member", username }),
    [username],
  );
  const list = useSharedGames(source, isMember);
  const message =
    list.state.status === "notFound" ? t("memberProfile.notFound") : null;

  return (
    <Screen edges={["bottom"]}>
      {message !== null ? (
        <View style={styles.center}>
          <Text
            style={[styles.message, { color: colors.foreground }]}
            testID="member-games-message"
          >
            {message}
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {auth.status === "loading" ? null : !isMember ||
            list.state.status === "signUp" ? (
            <SharedGamesSignUpOffer />
          ) : (
            <SharedGamesRows
              list={list}
              emptyTitle={t("sharedGames.list.empty")}
              showAuthor={false}
            />
          )}
        </ScrollView>
      )}
      <ModerationSnackbar />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
  },
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  message: {
    fontSize: fontSize.md,
    textAlign: "center",
  },
});
