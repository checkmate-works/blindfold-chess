import { useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../auth/use-auth";
import { Screen } from "../../../components";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../../../features/moderation";
import {
  SharedGamesRows,
  SharedGamesSignUpOffer,
} from "../../../features/shared-games/SharedGamesList";
import {
  notifySharedGamesChanged,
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
 * of this member (`shared-games-api.ts`), so the same rules hold: signed-in
 * members with a username only, and Report (naming the game) and Block
 * behind each row's "⋯". A block takes the whole list off at once, in
 * place, as on the profile, and Undo brings it back. A member the viewer may
 * not be shown reads "not available", never why.
 */
export default function MemberGamesScreen() {
  const { username = "" } = useLocalSearchParams<{ username: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember =
    auth.status === "signedIn" && typeof auth.account?.username === "string";
  const [blockedName, setBlockedName] = useState<string | null>(null);
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  const source = useMemo<SharedGamesSource>(
    () => ({ kind: "member", username }),
    [username],
  );
  const list = useSharedGames(source, isMember && blockedName === null);
  const message =
    blockedName !== null
      ? t("memberProfile.blocked", { name: blockedName })
      : list.state.status === "notFound"
        ? t("memberProfile.notFound")
        : null;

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
              onActions={setActionsFor}
              showAuthor={false}
            />
          )}
        </ScrollView>
      )}
      <PlayerActionsSheet
        player={actionsFor}
        onClose={() => setActionsFor(null)}
        onBlocked={() => setBlockedName(actionsFor?.name ?? username)}
        // A block still on its way when this screen is left lands, and
        // offers its Undo, on the profile underneath, whose own list has to
        // hear of it.
        onUnblocked={() => {
          setBlockedName(null);
          notifySharedGamesChanged();
        }}
        onReported={(gameId) => {
          list.hideGame(gameId);
          void list.reload();
        }}
      />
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
