import { ScrollView, StyleSheet, Text } from "react-native";
import { useTranslation } from "react-i18next";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { Screen } from "../../components";
import { fetchOwnChunks } from "../../features/chunks/chunks-api";
import {
  ChunksPanels,
  ChunksSignUpOffer,
} from "../../features/chunks/ChunksPanels";
import { usePagedProblems } from "../../features/problem-list/use-paged-problems";
import { ScreenNoticeSnackbar } from "../../navigation/ScreenNoticeSnackbar";
import { fontSize, spacing, useTheme } from "../../theme";

/**
 * Your Chunks (自分のチャンク): the chunks the viewer wrote, newest first,
 * each opening its page, where it is edited, settled or deleted. Pushed on
 * the root stack from the chunks list and from My Page's "Published".
 *
 * They are listed whether the server's text check has passed them yet or
 * not; one it has not says "In review" on its row, since nobody else sees
 * it until then.
 */
export default function OwnChunksScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const list = usePagedProblems(fetchOwnChunks, isMember);

  return (
    <Screen edges={[]} wide>
      <ScrollView contentContainerStyle={styles.content}>
        {auth.status === "loading" ? null : !isMember ? (
          <ChunksSignUpOffer />
        ) : (
          <>
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {t("chunks.list.mineNote")}
            </Text>
            <ChunksPanels
              list={list}
              emptyTitle={t("chunks.list.mineEmpty")}
              testID="own-chunks"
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
