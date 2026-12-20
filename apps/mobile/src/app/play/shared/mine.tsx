import { useMemo } from "react";
import { ScrollView, StyleSheet, Text } from "react-native";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../../auth/use-auth";
import { Screen } from "../../../components";
import {
  SharedGamesRows,
  SharedGamesSignUpOffer,
} from "../../../features/shared-games/SharedGamesList";
import { useSharedGames } from "../../../features/shared-games/use-shared-games";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * Your Published Games (自分が公開した対局): the games the viewer published,
 * newest first, each opening its page, where it is edited or withdrawn.
 * Pushed on the root stack from the shared games list.
 *
 * The viewer's own games are listed whether the server's text check has
 * passed them yet or not; one it has not says "In review" on its row, since
 * nobody else sees it until then. Hiding it instead would make a game look
 * gone right after it was published. Every row is the viewer's own, so none
 * has a "⋯" for Report and Block.
 */
export default function OwnSharedGamesScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember =
    auth.status === "signedIn" && auth.account?.username !== null;
  const source = useMemo(() => ({ kind: "mine" }) as const, []);
  const list = useSharedGames(source, isMember);
  const selfAvatarUrl =
    auth.status === "signedIn" ? auth.account?.avatarUrl : null;

  return (
    <Screen edges={[]}>
      <ScrollView contentContainerStyle={styles.content}>
        {auth.status === "loading" ? null : !isMember ||
          list.state.status === "signUp" ? (
          <SharedGamesSignUpOffer />
        ) : (
          <>
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {t("sharedGames.list.mineNote")}
            </Text>
            <SharedGamesRows
              list={list}
              emptyTitle={t("sharedGames.list.mineEmpty")}
              selfAvatarUrl={selfAvatarUrl}
              // Every row is the viewer's own: there is no "⋯" to open.
              onActions={() => undefined}
            />
          </>
        )}
      </ScrollView>
      <ScreenNoticeSnackbar />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
