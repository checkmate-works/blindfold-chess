import { useMemo, useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { Button, Card, ListRow, ListSection } from "../../components";
import { CommentSkeleton } from "../../components/CommentSkeleton";
import { postScreenNotice } from "../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../navigation/ScreenNoticeSnackbar";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import { showAuthPrompt } from "../account/auth-prompt";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../moderation";
import { TopicPostCard } from "./TopicPostCard";
import { visibleTopicPosts } from "./visible-topic-posts";
import {
  TopicPostComposerSheet,
  type PostComposeTarget,
} from "./TopicPostComposerSheet";
import { likeTopicPost, type TopicPost } from "./topics-api";
import type { TopicPostsList } from "./use-topic-posts";

/** Placeholder rows while a list first loads. */
const SKELETON_ROWS = 3;

/**
 * What a screen holds for its lists of posts: which sheet is open and for
 * what, and what the viewer blocked or reported on this screen, so a post
 * goes from the rows at once rather than at the next reading (a block's
 * Undo brings its author's posts back). The server leaves both out of every
 * later reading, so nothing outlives the screen.
 */
export type TopicPostsController = {
  readonly actionsFor: ModeratedPlayer | null;
  readonly composing: PostComposeTarget | null;
  readonly blockedUserIds: ReadonlySet<string>;
  readonly reportedIds: ReadonlySet<string>;
  readonly openActions: (player: ModeratedPlayer) => void;
  readonly closeActions: () => void;
  readonly compose: (target: PostComposeTarget) => void;
  readonly closeComposer: () => void;
  readonly onBlocked: (userId: string) => void;
  readonly onUnblocked: (userId: string) => void;
  readonly onReported: (postId: string) => void;
};

export function useTopicPostsController(): TopicPostsController {
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  const [composing, setComposing] = useState<PostComposeTarget | null>(null);
  const [blockedUserIds, setBlocked] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [reportedIds, setReported] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  return useMemo(
    () => ({
      actionsFor,
      composing,
      blockedUserIds,
      reportedIds,
      openActions: setActionsFor,
      closeActions: () => setActionsFor(null),
      compose: setComposing,
      closeComposer: () => setComposing(null),
      onBlocked: (userId) => setBlocked((ids) => new Set(ids).add(userId)),
      onUnblocked: (userId) =>
        setBlocked((ids) => {
          const next = new Set(ids);
          next.delete(userId);
          return next;
        }),
      onReported: (postId) => setReported((ids) => new Set(ids).add(postId)),
    }),
    [actionsFor, composing, blockedUserIds, reportedIds],
  );
}

/**
 * Likes or unlikes `post` at once and puts it right from the server's
 * answer through `setLike`; a failure puts it back and says so. The like's
 * route has no toggle, so the press goes away from the heart that was
 * drawn. Resolves when the server has answered.
 */
export async function pressTopicPostLike(
  post: TopicPost,
  setLike: (postId: string, liked: boolean, likeCount: number) => void,
  t: ReturnType<typeof useTranslation>["t"],
  router: ReturnType<typeof useRouter>,
): Promise<void> {
  const want = !post.liked;
  setLike(post.id, want, Math.max(0, post.likeCount + (want ? 1 : -1)));
  const result = await likeTopicPost(post, want);
  if (typeof result !== "string") {
    setLike(post.id, result.liked, result.likeCount);
    return;
  }
  setLike(post.id, post.liked, post.likeCount);
  if (result === "signedOut") showAuthPrompt("signedOut", t, router);
  else if (result === "profileRequired") showAuthPrompt("username", t, router);
  else Alert.alert(t("likes.failed"));
}

type RowsProps = {
  list: TopicPostsList;
  controller: TopicPostsController;
  /** The one line of an empty list. */
  emptyTitle: string;
  /** The section's heading, when the screen has other sections. */
  title?: string;
  showTopic?: boolean;
  showAuthor?: boolean;
  /** Shows no more than this many rows and no "Load more" (a profile). */
  limit?: number;
};

/**
 * The rows of a list of posts in their panel: skeleton rows of a post's
 * shape until the first answer, then the posts, "Load more" while there are
 * more, and one line for an empty list or a failure. A row opens the post's
 * page (`app/topics/posts/[postId].tsx`).
 *
 * The screen draws `TopicPostOverlays` last in its outermost view, fed by
 * the same controller.
 */
export function TopicPostRows({
  list,
  controller,
  emptyTitle,
  title,
  showTopic,
  showAuthor,
  limit,
}: RowsProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const { state } = list;
  // The posts whose like is on its way: a second press waits for it.
  const [liking, setLiking] = useState<ReadonlySet<string>>(() => new Set());

  const like = (post: TopicPost) => {
    if (liking.has(post.id)) return;
    setLiking((ids) => new Set(ids).add(post.id));
    void pressTopicPostLike(post, list.setLike, t, router).then(() =>
      setLiking((ids) => {
        const next = new Set(ids);
        next.delete(post.id);
        return next;
      }),
    );
  };

  if (state.status === "loading") {
    return (
      <ListSection title={title}>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <View key={i} style={styles.skeleton}>
            <CommentSkeleton index={i} />
          </View>
        ))}
      </ListSection>
    );
  }
  if (state.status !== "loaded") {
    return (
      <ListSection title={title}>
        <ListRow
          title={t("topics.loadFailed")}
          subtitle={t("sharedGames.list.tapToRetry")}
          accessory="none"
          onPress={() => void list.reload()}
          testID="topic-posts-failed"
        />
      </ListSection>
    );
  }
  const visible = visibleTopicPosts(state.posts, controller);
  const shown = limit === undefined ? visible : visible.slice(0, limit);
  return (
    <ListSection title={title}>
      {shown.length === 0 ? (
        <ListRow title={emptyTitle} testID="topic-posts-empty" />
      ) : (
        shown.map((post) => (
          <TopicPostCard
            key={post.id}
            post={post}
            showTopic={showTopic}
            showAuthor={showAuthor}
            onOpen={() =>
              router.push({
                pathname: "/topics/posts/[postId]",
                params: {
                  postId: post.id,
                  kind: post.topicKind,
                  key: post.topicKey,
                },
              })
            }
            onActions={controller.openActions}
            onOwn={(own) => controller.compose({ kind: "own", post: own })}
            onLike={like}
          />
        ))
      )}
      {limit === undefined && state.hasMore ? (
        <ListRow
          key="more"
          title={
            state.more === "loading"
              ? t("records.loading")
              : state.more === "failed"
                ? t("sharedGames.list.loadMoreFailed")
                : t("sharedGames.list.loadMore")
          }
          accessory="none"
          disabled={state.more === "loading"}
          onPress={list.loadMore}
          testID="topic-posts-more"
        />
      ) : null}
    </ListSection>
  );
}

/**
 * The sheets a list of posts opens and the snackbars that answer them: the
 * composer (a new post, the viewer's own post's Edit and Delete), Report
 * and Block on another member's post, the notice of a deleted post and the
 * block's notice with its Undo. Drawn last in the screen's outermost view,
 * outside its scrolling body.
 */
export function TopicPostOverlays({
  controller,
  onChanged,
}: {
  controller: TopicPostsController;
  /** A post was written, changed, deleted, or a block was undone. */
  onChanged: () => void;
}) {
  return (
    <>
      <TopicPostComposerSheet
        target={controller.composing}
        onClose={controller.closeComposer}
        onChanged={onChanged}
        onDeleted={() => {
          postScreenNotice({ kind: "topicPostDeleted" });
          onChanged();
        }}
      />
      <PlayerActionsSheet
        player={controller.actionsFor}
        onClose={controller.closeActions}
        onBlocked={controller.onBlocked}
        onUnblocked={(userId) => {
          controller.onUnblocked(userId);
          onChanged();
        }}
        onReported={controller.onReported}
      />
      <ScreenNoticeSnackbar />
      <ModerationSnackbar />
    </>
  );
}

/**
 * What a player who may not see members' posts is offered in their place:
 * signing up (or in) when signed out, choosing a username when signed in
 * without one. The squares, the openings and their boards stay open to
 * them; only what members wrote waits for an account, since a viewer
 * without one could neither report nor block.
 */
export function TopicPostsSignUpOffer() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const needsUsername = useAuth().status === "signedIn";

  return (
    <Card style={styles.offer}>
      <Text
        style={[styles.offerMessage, { color: colors.foreground }]}
        testID="topic-posts-offer"
      >
        {needsUsername
          ? t("topics.usernameMessage")
          : t("topics.signUpMessage")}
      </Text>
      <View style={styles.offerActions}>
        {needsUsername ? (
          <Button
            title={t("recordCta.usernameButton")}
            size="lg"
            fullWidth
            onPress={() => router.push("/setup-username")}
            testID="topic-posts-username-cta"
          />
        ) : (
          <>
            <Button
              title={t("recordCta.signUpButton")}
              size="lg"
              fullWidth
              onPress={() => router.push("/sign-up")}
              testID="topic-posts-sign-up-cta"
            />
            <Button
              title={t("recordCta.signIn")}
              variant="ghost"
              size="sm"
              onPress={() => router.push("/sign-in")}
              testID="topic-posts-sign-in-cta"
            />
          </>
        )}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  skeleton: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  offer: {
    gap: spacing.md,
  },
  offerMessage: {
    fontSize: fontSize.md,
    lineHeight: 22,
    fontWeight: fontWeight.semibold,
  },
  offerActions: {
    gap: spacing.xs,
    alignItems: "center",
  },
});
