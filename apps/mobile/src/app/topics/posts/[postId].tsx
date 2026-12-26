import { useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { MOBILE_TOPIC_KINDS } from "@blindfold-chess/features/mobile-api";

import { hasUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import { ListRow, ListSection, Screen } from "../../../components";
import { ScreenMessage } from "../../../components/ScreenMessage";
import { useLikePress } from "../../../features/likes/use-like-press";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
} from "../../../features/moderation";
import { useTopicCommentsController } from "../../../features/topic-comments/TopicCommentOverlays";
import { TopicCommentComposerSheet } from "../../../features/topic-comments/TopicCommentComposerSheet";
import { TopicComments } from "../../../features/topic-comments/TopicComments";
import { TopicPostCard } from "../../../features/topics/TopicPostCard";
import {
  TopicPostComposerSheet,
  type PostComposeTarget,
} from "../../../features/topics/TopicPostComposerSheet";
import { TopicPostsSignUpOffer } from "../../../features/topics/TopicPostsList";
import {
  fetchTopicPost,
  likeTopicPost,
  postThreadTopic,
  type TopicPost,
} from "../../../features/topics/topics-api";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { useFetchedRecord } from "../../../lib/use-fetched-record";
import { useScrollIntoView } from "../../../lib/use-scroll-into-view";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * Topic post (トピックの投稿, the web's `/topics/squares/<square>/<id>` and
 * `/topics/openings/<slug>/<id>`): one post under a square or an opening
 * with the replies in its thread. Pushed on the root stack from a row of
 * any list of posts and from a notification, as
 * `/topics/posts/<id>?kind=&key=`; a notification about a reply adds
 * `&comment=<id>`, which opens the page on that reply.
 *
 * @description
 * The post is drawn whole (`TopicPostCard`): the text, an opening's
 * ratings, a validated position or game, its like. A row under it opens the
 * square or the opening it is about, since a notification or a profile
 * leads here without passing through the topic. The replies are the
 * thread's comments, drawn and written with the parts every topic's
 * comments use (`TopicComments`, `TopicCommentComposerSheet`); when the
 * author takes replies from followers only or from nobody and the viewer is
 * not one who may, the write row and each "Reply" are left out and a line
 * says why.
 *
 * Other members' text throughout, so the screen is for a signed-in member
 * with a username: anyone else is offered an account and nothing is asked
 * of the server. A post the viewer may not be shown (deleted, not yet
 * through the text check, its author blocked or unnameable, reported by the
 * viewer) reads "not available", never why.
 *
 * Report and Block are behind the post's "⋯" and each reply's, one sheet
 * for both. Reporting the post, or blocking its author, closes the page
 * once the sheet is closed, and the block's notice with its Undo comes up
 * on the screen underneath; a reply's report or its author's block only
 * takes replies off this page. The viewer's own post has Edit and Delete
 * instead; deleting it closes the page and the screen underneath says so.
 */
export default function TopicPostScreen() {
  const params = useLocalSearchParams<{
    postId: string;
    kind?: string;
    key?: string;
    comment?: string;
  }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember = hasUsername(auth);
  const locale = i18n.language;
  const kind = MOBILE_TOPIC_KINDS.find((k) => k === params.kind);
  const key = params.key ?? "";
  const postId = params.postId ?? "";
  // Raised after the viewer edited the post: it is read again.
  const [version, setVersion] = useState(0);
  const { state, loaded } = useFetchedRecord(
    `${kind ?? ""}\n${key}\n${postId}\n${locale}\n${isMember}\n${version}`,
    () =>
      !isMember
        ? // Nothing is asked for anyone else, and nothing is answered
          // either: while the session is still being read the page keeps
          // its spinner (answering "not found" here would flash that
          // message at a member opening the page from a notification),
          // and a signed-out player is shown the account offer instead.
          new Promise<never>(() => {})
        : kind
          ? fetchTopicPost(kind, key, postId, locale)
          : Promise.resolve("notFound" as const),
  );
  // The like as last pressed here, over what the post was read with.
  const [like, setLike] = useState<{
    id: string;
    liked: boolean;
    likeCount: number;
  } | null>(null);
  const comments = useTopicCommentsController();
  const { scrollRef, onScrollViewLayout, scrollIntoView } = useScrollIntoView();
  const [composing, setComposing] = useState<PostComposeTarget | null>(null);
  const left = useRef(false);
  const leaveWhenClosed = useRef(false);

  const read = loaded?.post ?? null;
  const post: TopicPost | null =
    read && like?.id === read.id
      ? { ...read, liked: like.liked, likeCount: like.likeCount }
      : read;
  const threadTopic = useMemo(
    () =>
      kind && loaded
        ? postThreadTopic(
            { topicKind: kind, topicKey: key, id: postId },
            locale,
          )
        : null,
    [kind, key, postId, locale, loaded],
  );

  const leave = () => {
    if (left.current) return;
    left.current = true;
    if (router.canGoBack()) router.back();
    else router.replace("/topics");
  };

  const pressLike = useLikePress();
  const likePost = (target: TopicPost) =>
    pressLike(
      target,
      (want) => likeTopicPost(target, want),
      (liked, likeCount) => setLike({ id: target.id, liked, likeCount }),
    );

  const openTopic = (of: TopicPost) =>
    of.topicKind === "squares"
      ? router.push({
          pathname: "/topics/squares/[square]",
          params: { square: of.topicKey },
        })
      : router.push({
          pathname: "/topics/openings/[slug]",
          params: {
            slug: of.topicKey,
            ...(of.topicName ? { name: of.topicName } : {}),
          },
        });

  const closedNote =
    loaded && !loaded.canReply
      ? loaded.post.replyPermission === "followers"
        ? t("topicComments.errors.followRequired")
        : t("topicComments.errors.repliesDisabled")
      : null;

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{ title: t("topics.post.title") }} />
      {auth.status !== "loading" && !isMember ? (
        <View style={styles.content}>
          <TopicPostsSignUpOffer />
        </View>
      ) : post === null || loaded === null ? (
        <ScreenMessage
          message={
            state === null
              ? null
              : state === "notFound"
                ? t("topics.post.notFound")
                : t("topics.loadFailed")
          }
          testID="topic-post-message"
        />
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          onLayout={onScrollViewLayout}
        >
          <ListSection>
            <TopicPostCard
              post={post}
              onActions={comments.list.onActions}
              onOwn={(own) => setComposing({ kind: "own", post: own })}
              onLike={likePost}
            />
            <ListRow
              title={
                post.topicKind === "squares"
                  ? t("topics.squareTopic", { square: post.topicKey })
                  : (post.topicName ?? post.topicKey)
              }
              subtitle={t("topics.post.openTopic")}
              onPress={() => openTopic(post)}
              testID="topic-post-topic"
            />
          </ListSection>
          {closedNote !== null ? (
            <Text
              style={[styles.note, { color: colors.mutedForeground }]}
              testID="topic-post-replies-closed"
            >
              {closedNote}
            </Text>
          ) : null}
          {threadTopic !== null && (
            <TopicComments
              topic={threadTopic}
              {...comments.list}
              canWrite={loaded.canReply}
              focusCommentId={params.comment}
              scrollIntoView={scrollIntoView}
            />
          )}
        </ScrollView>
      )}
      {threadTopic !== null && (
        <TopicCommentComposerSheet
          topic={threadTopic}
          target={comments.composing}
          onClose={comments.closeComposer}
          onChanged={comments.refresh}
        />
      )}
      <TopicPostComposerSheet
        target={composing}
        onClose={() => setComposing(null)}
        onChanged={() => setVersion((v) => v + 1)}
        onDeleted={() => {
          postScreenNotice({ kind: "topicPostDeleted" });
          leave();
        }}
      />
      <PlayerActionsSheet
        player={comments.actionsFor}
        onClose={() => {
          comments.closeActions();
          if (leaveWhenClosed.current) leave();
        }}
        onBlocked={(userId) => {
          // A replier's block takes only their replies off; the author's
          // closes the page, and its Undo comes up on the screen below.
          if (userId === read?.author?.userId) leave();
          else comments.onBlocked(userId);
        }}
        onUnblocked={comments.onUnblocked}
        onReported={(targetId) => {
          if (targetId === postId) leaveWhenClosed.current = true;
          else comments.onReported(targetId);
        }}
      />
      <ScreenNoticeSnackbar leaving={left} />
      <ModerationSnackbar leaving={left} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
    marginTop: spacing.md,
  },
});
