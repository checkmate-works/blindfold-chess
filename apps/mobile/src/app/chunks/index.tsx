import { useCallback, useState } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { mayHaveUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  AboveFloatingActionButton,
  FilterChips,
  FloatingActionButton,
  Screen,
  useFloatingActionButtonClearance,
} from "../../components";
import {
  CHUNK_FILTERS,
  fetchChunks,
  type ChunkFilter,
} from "../../features/chunks/chunks-api";
import {
  ChunksPanels,
  ChunksSignUpOffer,
} from "../../features/chunks/ChunksPanels";
import { ModerationSnackbar } from "../../features/moderation";
import { ProblemListSkeleton } from "../../features/problem-list/ProblemListSections";
import { usePagedProblems } from "../../features/problem-list/use-paged-problems";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";
import { ScreenNoticeSnackbar } from "../../navigation/ScreenNoticeSnackbar";
import { spacing } from "../../theme";

/**
 * Chunks (チャンク): the catalogue of piece-coordination patterns members
 * write — the web's `/chunks`. Every chunk, those still asking for feedback,
 * or those settled, a page at a time, and over them a "+" that opens the form
 * for a new one. Pushed on the root stack from My Page.
 *
 * @description
 * A chunk is text another member wrote, so the screen is open only to a
 * signed-in member with a username, who can report and block; anyone else
 * sees the offer of what is missing, and the chunks are not asked for. The
 * server sends another member's chunk only once the text check has passed
 * its current text, by an author the app can name, never across a block and
 * never one the viewer reported (`chunks-api.ts`). The viewer's own are in
 * the list before the check too, marked "In review", so a chunk does not
 * look gone right after it is written. Their list of their own is reached
 * from My Page's "Published" section, not from here.
 *
 * The "+" has nothing to ask first, unlike the puzzle list's: the form keeps
 * no unfinished chunk to go on with, and a chunk with the status "draft" is
 * one other members already see and suggest changes to. It is drawn only
 * where the list is: the sign-up offer is the one thing to do on the screen
 * for anyone else.
 *
 * Report and Block are on a chunk's page, not on a row, so the list takes
 * nothing off itself: it is read again when the player comes back, and the
 * server no longer sends what was reported or whose author was blocked. The
 * page closes as either happens and leaves its notice to this screen,
 * which therefore renders both snackbars, above the button.
 *
 * The web's status filter is a row of chips here; its repertoire links are
 * left out, since the app shows no repertoires.
 */
export default function ChunksScreen() {
  // chunks.list.filters.{all,draft,published},
  // chunks.list.empty.{all,draft,published}
  const { t } = useTranslation();
  const router = useRouter();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const [filter, setFilter] = useState<ChunkFilter>("all");

  // One list per filter, kept, so that a chip tapped again draws what it
  // showed at once; only the one shown is read.
  const all = usePagedProblems(
    useCallback((page: number) => fetchChunks("all", page), []),
    isMember && filter === "all",
  );
  const drafts = usePagedProblems(
    useCallback((page: number) => fetchChunks("draft", page), []),
    isMember && filter === "draft",
  );
  const published = usePagedProblems(
    useCallback((page: number) => fetchChunks("published", page), []),
    isMember && filter === "published",
  );
  const list = { all, draft: drafts, published }[filter];
  const pullToRefresh = usePullToRefresh(list.reload);
  const buttonClearance = useFloatingActionButtonClearance();

  const closed = auth.status !== "loading" && !isMember;
  return (
    <Screen edges={[]} wide>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: buttonClearance + spacing.md },
        ]}
        refreshControl={
          closed ? undefined : <RefreshControl {...pullToRefresh} />
        }
      >
        {closed ? (
          <ChunksSignUpOffer />
        ) : (
          <>
            <View style={styles.chips}>
              <FilterChips
                options={CHUNK_FILTERS.map((f) => ({
                  value: f,
                  label: t(`chunks.list.filters.${f}`),
                }))}
                selected={filter}
                onSelect={(value) => {
                  const next = CHUNK_FILTERS.find((f) => f === value);
                  if (next) setFilter(next);
                }}
                accessibilityLabel={t("chunks.list.filterLabel")}
                testID="chunks-filter"
              />
            </View>
            {auth.status === "loading" ? (
              <ProblemListSkeleton subtitle />
            ) : (
              <ChunksPanels
                list={list}
                emptyTitle={t(`chunks.list.empty.${filter}`)}
                testID="chunks"
              />
            )}
          </>
        )}
      </ScrollView>
      {isMember && (
        <FloatingActionButton
          icon="add"
          onPress={() => router.push("/chunks/new")}
          accessibilityLabel={t("chunks.list.write")}
          testID="chunk-create"
        />
      )}
      <AboveFloatingActionButton>
        <ScreenNoticeSnackbar />
        <ModerationSnackbar />
      </AboveFloatingActionButton>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.md,
  },
  // Cancels the screen's side padding: the chips scroll under its edges and
  // line up with the content at rest (`FilterChips`).
  chips: {
    marginHorizontal: -spacing.md,
  },
});
