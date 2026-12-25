import { useEffect, useMemo, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { mayHaveUsername } from "../auth/membership";
import { useAuth } from "../auth/use-auth";
import {
  BoardThumb,
  FilterChips,
  ListRow,
  ListSection,
  Screen,
} from "../components";
import {
  LIKED_KINDS,
  fetchLatestLikedKind,
  fetchLikedMemoryPositions,
  fetchLikedPuzzles,
  type LikedKind,
  type LikedProblem,
} from "../features/liked/liked-api";
import {
  OWN_PROBLEM_ROUTES,
  type OwnProblemKind,
} from "../features/own-problems/own-problems-api";
import { fetchLikedChunks } from "../features/chunks/chunks-api";
import { ChunksPanels } from "../features/chunks/ChunksPanels";
import {
  ProblemListSections,
  ProblemListSkeleton,
} from "../features/problem-list/ProblemListSections";
import { usePagedProblems } from "../features/problem-list/use-paged-problems";
import {
  SharedGamesRows,
  SharedGamesSignUpOffer,
} from "../features/shared-games/SharedGamesList";
import { useSharedGames } from "../features/shared-games/use-shared-games";
import {
  TopicPostOverlays,
  TopicPostRows,
  useTopicPostsController,
} from "../features/topics/TopicPostsList";
import type { TopicPostsSource } from "../features/topics/topics-api";
import { useTopicPosts } from "../features/topics/use-topic-posts";
import { usePullToRefresh } from "../lib/use-pull-to-refresh";
import { fontSize, spacing, useTheme } from "../theme";

/**
 * Liked (いいねしたもの): the puzzles, position-memory problems, published
 * games, topic posts and chunks the viewer liked, one kind at a time, the
 * latest like first. Pushed on the root stack from My Page.
 *
 * @description
 * More than the web's `/mypage/likes`, which lists only the posts under the
 * square and opening topics: the web has no list of the other three.
 *
 * One kind at a time rather than all in one list: a problem's row is its
 * board and a game's its author and result, and the two do not read as one
 * list. It opens on the kind of the latest like, so that a member who only
 * likes games is not met by an empty list of puzzles; until that is known the
 * rows are placeholders, and a chip tapped meanwhile wins.
 *
 * A like made on the web can be on something the app may not show (another
 * member's problem that is not featured, a game its text check has not
 * passed). The server leaves those out, so the note under the list says that
 * it holds what the app can show, and My Page's row shows no count.
 *
 * A like is taken back on the thing's own page; the list is read again on the
 * way back. The games are other members' content, so the screen is closed to
 * a signed-out player and renders `ModerationSnackbar`: a game's page closes
 * as its author is blocked and leaves the notice to this screen. The posts
 * are other members' text, each row with its own "⋯" for Report and Block
 * (`TopicPostRows`), whose sheets and snackbars are `TopicPostOverlays`.
 *
 * Announcements are left out: they have a list of their own.
 */
const LIKED_POSTS: TopicPostsSource = { kind: "liked" };

export default function LikedScreen() {
  // Keys here: liked.kinds.{puzzle,memoryPosition,sharedGame,topicPost},
  // and liked.empty.{puzzle,memoryPosition,sharedGame,topicPost} written
  // out below. The chunks' words are under `chunks.*` with the rest of
  // theirs.
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const [kind, setKind] = useState<LikedKind | null>(null);

  useEffect(() => {
    if (!isMember) return;
    let active = true;
    void fetchLatestLikedKind().then((latest) => {
      if (active) setKind((chosen) => chosen ?? latest ?? "puzzle");
    });
    return () => {
      active = false;
    };
  }, [isMember]);

  // All four are kept here, so that a chip tapped again draws what it
  // showed at once; only the one shown is read.
  const puzzles = usePagedProblems(
    fetchLikedPuzzles,
    isMember && kind === "puzzle",
  );
  const memoryPositions = usePagedProblems(
    fetchLikedMemoryPositions,
    isMember && kind === "memoryPosition",
  );
  const gamesSource = useMemo(() => ({ kind: "liked" }) as const, []);
  const games = useSharedGames(gamesSource, isMember && kind === "sharedGame");
  const chunks = usePagedProblems(
    fetchLikedChunks,
    isMember && kind === "chunk",
  );
  const posts = useTopicPosts(LIKED_POSTS, isMember && kind === "topicPost");
  const postsController = useTopicPostsController();
  const reload = {
    puzzle: puzzles.reload,
    memoryPosition: memoryPositions.reload,
    sharedGame: games.reload,
    chunk: chunks.reload,
    topicPost: posts.reload,
  };
  const pullToRefresh = usePullToRefresh(async () => {
    if (kind) await reload[kind]();
  });

  const emptyRow = (title: string) => (
    <ListSection>
      <ListRow title={title} testID="liked-empty" />
    </ListSection>
  );

  const closed =
    auth.status !== "loading" && (!isMember || games.state.status === "signUp");

  return (
    <Screen edges={[]} wide>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          closed ? undefined : <RefreshControl {...pullToRefresh} />
        }
      >
        {closed ? (
          <SharedGamesSignUpOffer />
        ) : (
          <>
            <View style={styles.chips}>
              <FilterChips
                options={LIKED_KINDS.map((k) => ({
                  value: k,
                  label:
                    k === "chunk" ? t("chunks.title") : t(`liked.kinds.${k}`),
                }))}
                selected={kind ?? ""}
                onSelect={(value) => {
                  const next = LIKED_KINDS.find((k) => k === value);
                  if (next) setKind(next);
                }}
                accessibilityLabel={t("liked.kindLabel")}
                testID="liked-kind"
              />
            </View>
            {kind === null ? (
              <ProblemListSkeleton subtitle />
            ) : kind === "puzzle" ? (
              <ProblemListSections
                list={puzzles}
                renderRow={(problem) => (
                  <LikedProblemRow
                    key={problem.id}
                    kind="puzzle"
                    problem={problem}
                  />
                )}
                empty={emptyRow(t("liked.empty.puzzle"))}
                subtitle
                testID="liked-puzzles"
              />
            ) : kind === "memoryPosition" ? (
              <ProblemListSections
                list={memoryPositions}
                renderRow={(problem) => (
                  <LikedProblemRow
                    key={problem.id}
                    kind="memoryPosition"
                    problem={problem}
                  />
                )}
                empty={emptyRow(t("liked.empty.memoryPosition"))}
                testID="liked-memory-positions"
              />
            ) : kind === "chunk" ? (
              <ChunksPanels
                list={chunks}
                emptyTitle={t("chunks.list.likedEmpty")}
                testID="liked-chunks"
              />
            ) : kind === "topicPost" ? (
              <TopicPostRows
                list={posts}
                controller={postsController}
                emptyTitle={t("liked.empty.topicPost")}
                showTopic
              />
            ) : (
              <SharedGamesRows
                list={games}
                emptyTitle={t("liked.empty.sharedGame")}
                selfAvatarUrl={
                  auth.status === "signedIn" ? auth.account?.avatarUrl : null
                }
              />
            )}
            <Text style={[styles.note, { color: colors.mutedForeground }]}>
              {t("liked.note")}
            </Text>
          </>
        )}
      </ScrollView>
      <TopicPostOverlays
        controller={postsController}
        onChanged={() => void posts.reload()}
      />
    </Screen>
  );
}

/**
 * The featured lists' row: the board, the title and, for a puzzle, the side
 * to move. Position memory asks only for the position, so it has none.
 */
function LikedProblemRow({
  kind,
  problem,
}: {
  kind: OwnProblemKind;
  problem: LikedProblem;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const side = isBlackToMoveFromFen(problem.fen)
    ? t("puzzle.blackToMove")
    : t("puzzle.whiteToMove");
  return (
    <ListRow
      leading={<BoardThumb fen={problem.fen} />}
      title={problem.title}
      subtitle={kind === "puzzle" ? side : undefined}
      onPress={() =>
        router.push({
          pathname: `${OWN_PROBLEM_ROUTES[kind].practice}/[id]`,
          params: { id: problem.id, title: problem.title },
        })
      }
      testID={`liked-problem-${problem.id}`}
    />
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  // Cancels the screen's side padding: the chips scroll under its edges and
  // line up with the content at rest (`FilterChips`).
  chips: {
    marginHorizontal: -spacing.md,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
});
