import { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import {
  Stack,
  useFocusEffect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";
import { useTranslation } from "react-i18next";

import { mayHaveUsername, viewerAvatarUrl } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import {
  BoardThumb,
  Button,
  ListIcon,
  ListRow,
  ListSection,
  Screen,
} from "../../../components";
import { MemberAvatar } from "../../../components/MemberAvatar";
import { MoreButton } from "../../../components/MoreButton";
import { ChunkBoard } from "../../../features/chunks/ChunkBoard";
import {
  chunkAuthorName,
  chunkStatusLabel,
} from "../../../features/chunks/ChunkRow";
import {
  chunkCommentTopic,
  chunkErrorKey,
  currentChunkSlug,
  deleteChunk,
  fetchChunk,
  publishChunk,
  type ChunkDetail,
} from "../../../features/chunks/chunks-api";
import { ChunksSignUpOffer } from "../../../features/chunks/ChunksPanels";
import { LikeToggle } from "../../../features/likes/LikeButton";
import { MemberLink } from "../../../features/members/MemberLink";
import { OWN_PROBLEM_ROUTES } from "../../../features/own-problems/own-problems-api";
import { SharedGameRow } from "../../../features/shared-games/SharedGameRow";
import {
  TopicCommentOverlays,
  useTopicCommentsController,
} from "../../../features/topic-comments/TopicCommentOverlays";
import { TopicComments } from "../../../features/topic-comments/TopicComments";
import { postScreenNotice } from "../../../navigation/screen-notice";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";
import { formatLocalDate } from "../../../lib/format-local-date";
import { useScrollIntoView } from "../../../lib/use-scroll-into-view";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";

/**
 * Chunk (チャンク): one piece-coordination pattern a member wrote — the
 * web's `/chunks/<slug>`. The representative position with its arrows and
 * circles, the title and description, the author, the like, the problems
 * and published games that link it, and the comments. Pushed on the root
 * stack, never as a modal: it leads on to a member's profile, to problems
 * and games, and to its own forms.
 *
 * @description
 * The title and description are drawn as plain text, exactly as written: no
 * Markdown and no link detection, so an address a member wrote cannot be
 * tapped. The web renders the description as Markdown; the app does not,
 * for the reason a published game's description is plain here.
 *
 * Like every screen that shows another member's text it is closed to
 * anyone who is not a signed-in member with a username. A chunk the server
 * will not show this viewer (deleted, its author blocked either way or
 * gone, reported by the viewer, not checked yet and not theirs) is one
 * line. The author's line carries "⋯": the report names the chunk, so the
 * moderators get its text, and Block is on its author. Either takes the
 * page away, back to the list, which reads itself again without the chunk.
 *
 * Of what links the chunk only what the app shows on its own pages is
 * listed: featured problems and the viewer's own, and published games under
 * the rules of their list. Repertoire lines are left out, since the app has
 * no repertoires. Linking a problem or a game to a chunk stays on the web.
 *
 * While the chunk is still asking for feedback ("Feedback wanted", the
 * server's `draft`), its author edits it, settles it or deletes it here,
 * and reads the edit requests other members sent; another member sends one,
 * or looks at the one they sent. Settling locks the chunk for good and
 * deleting cannot be undone, so each asks first; an edit request is closed
 * by either.
 *
 * A notification about a comment opens the page as `?comment=<id>`, with the
 * comment scrolled into sight and highlighted for a moment.
 */
export default function ChunkScreen() {
  const params = useLocalSearchParams<{
    slug: string;
    title?: string;
    comment?: string;
  }>();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const auth = useAuth();
  const isMember = mayHaveUsername(auth);
  const locale = i18n.language;
  // The slug the page reads under: the one it was opened with, until the
  // form renames the chunk.
  const [slug, setSlug] = useState(params.slug ?? "");
  const request = isMember && slug ? `${slug}|${locale}` : null;

  const [answer, setAnswer] = useState<{
    request: string;
    result: ChunkDetail | "notFound" | "failed";
  } | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Read on every focus, not once: coming back from the form shows the
  // edited text, and from the edit requests an accepted one. A failed read
  // keeps the chunk already shown.
  useFocusEffect(
    useCallback(() => {
      if (request === null) return;
      // The form renamed the chunk: the page goes on under its new slug.
      const current = currentChunkSlug(slug);
      if (current !== slug) {
        setSlug(current);
        router.setParams({ slug: current });
        return;
      }
      let active = true;
      void fetchChunk(slug, locale).then((result) => {
        if (!active) return;
        setAnswer((prev) =>
          result === "failed" &&
          prev?.request === request &&
          typeof prev.result === "object"
            ? prev
            : { request, result },
        );
      });
      return () => {
        active = false;
      };
      // `attempt` reads it again after a failure's retry or a change made here.
    }, [request, slug, locale, router, attempt]), // oxlint-disable-line react/exhaustive-deps
  );

  const header = (title: string) => <Stack.Screen options={{ title }} />;
  const fallbackTitle = params.title ?? t("chunks.title");

  if (auth.status === "loading") {
    return <Screen edges={["bottom"]}>{header(fallbackTitle)}</Screen>;
  }
  if (!isMember) {
    return (
      <Screen edges={["bottom"]} style={styles.message}>
        {header(t("chunks.title"))}
        <ChunksSignUpOffer />
      </Screen>
    );
  }

  const result = answer?.request === request ? answer.result : null;
  if (result === null || typeof result === "string") {
    return (
      <Screen edges={["bottom"]} style={styles.center}>
        {header(result === null ? fallbackTitle : t("chunks.title"))}
        {result === null ? (
          <ActivityIndicator size="large" color={colors.primary} />
        ) : (
          <View style={styles.messageBody}>
            <Text
              style={[styles.messageText, { color: colors.foreground }]}
              testID={`chunk-${result}`}
            >
              {result === "notFound"
                ? t("chunks.detail.notFound")
                : t("chunks.detail.loadFailed")}
            </Text>
            {result === "failed" ? (
              <Button
                title={t("chunks.retry")}
                variant="outline"
                onPress={() => setAttempt((n) => n + 1)}
              />
            ) : null}
          </View>
        )}
      </Screen>
    );
  }
  return (
    <ChunkPage
      chunk={result}
      reload={() => setAttempt((n) => n + 1)}
      focusCommentId={params.comment}
    />
  );
}

/** The screen's side padding, which the board's width is taken from. */
const SIDE_PADDING = spacing.md;

function ChunkPage({
  chunk,
  reload,
  focusCommentId,
}: {
  chunk: ChunkDetail;
  /** Reads the chunk again, after a change made on the page itself. */
  reload: () => void;
  /** The comment a notification opened the page on. */
  focusCommentId: string | undefined;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const auth = useAuth();
  const comments = useTopicCommentsController();
  const { scrollRef, onScrollViewLayout, scrollIntoView } = useScrollIntoView();
  const commentTopic = useMemo(
    () => chunkCommentTopic(chunk.slug, i18n.language),
    [chunk.slug, i18n.language],
  );
  const [busy, setBusy] = useState<"publish" | "delete" | null>(null);
  const reported = useRef(false);
  const left = useRef(false);

  const author = chunk.author;
  const authorName = chunkAuthorName(t, chunk);
  const selfAvatarUrl = viewerAvatarUrl(auth);
  const avatarUrl = author ? author.avatarUrl : selfAvatarUrl;
  const date = formatLocalDate(chunk.createdAt, i18n.language);
  const isDraft = chunk.status === "draft";

  // Once the chunk is reported, its author blocked or the chunk deleted, it
  // is not this viewer's to look at any more. Only once, as a report's
  // "Block this member too" does both.
  const leave = () => {
    if (left.current) return;
    left.current = true;
    if (router.canGoBack()) router.back();
    else router.replace("/chunks");
  };

  // The author line's "⋯" opens the same sheet as a comment's; what this
  // page adds is that a report of the chunk or a block of its author
  // closes it.
  const overlays = {
    ...comments,
    closeActions: () => {
      comments.closeActions();
      if (reported.current) leave();
    },
    onBlocked: (userId: string) => {
      if (userId === author?.userId) leave();
      else comments.onBlocked(userId);
    },
    onReported: (targetId: string) => {
      if (targetId === chunk.id) reported.current = true;
      else comments.onReported(targetId);
    },
  };

  const fail = (code: string) =>
    // chunks.errors.{titleRequired,titleTooLong,slugRequired,slugTooLong,
    // slugInvalid,slugTaken,descriptionTooLong,descriptionRequired,
    // cannotEditPublished,nothingProposed,commentTooLong,alreadyHasPending,
    // alreadyResolved,chunkNotDraft,ownerCannotPropose,blocked,
    // termsAcceptanceRequired,rateLimited,notFound,signedOut,offline,generic}
    Alert.alert(t(chunkErrorKey(code)));

  const publish = () => {
    if (busy !== null) return;
    Alert.alert(
      t("chunks.detail.publishConfirm.title"),
      t("chunks.detail.publishConfirm.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("chunks.detail.publishConfirm.confirm"),
          onPress: () => {
            setBusy("publish");
            void publishChunk(chunk.slug).then((result) => {
              setBusy(null);
              if ("error" in result) {
                fail(result.error);
                return;
              }
              postScreenNotice({ kind: "chunkPublished" });
              // The page stays, and is read again as settled.
              reload();
            });
          },
        },
      ],
    );
  };

  const remove = () => {
    if (busy !== null) return;
    Alert.alert(
      t("chunks.detail.deleteConfirm.title"),
      t("chunks.detail.deleteConfirm.message"),
      [
        { text: t("common.cancel"), style: "cancel" },
        {
          text: t("chunks.detail.deleteConfirm.confirm"),
          style: "destructive",
          onPress: () => {
            setBusy("delete");
            void deleteChunk(chunk.slug).then((result) => {
              setBusy(null);
              if ("error" in result) {
                fail(result.error);
                return;
              }
              leave();
              postScreenNotice({ kind: "chunkDeleted" });
            });
          },
        },
      ],
    );
  };

  const feedback =
    isDraft && chunk.feedbackTopics.length > 0
      ? t("chunks.detail.feedbackWanted", {
          // chunks.form.feedbackTopics.{title,description}
          topics: chunk.feedbackTopics
            .map((topic) => t(`chunks.form.feedbackTopics.${topic}`))
            .join(t("chunks.detail.topicSeparator")),
        })
      : null;

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen options={{ title: chunk.title }} />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        onLayout={onScrollViewLayout}
      >
        <View style={styles.board}>
          <ChunkBoard
            fen={chunk.representativeFen}
            annotations={chunk.annotations}
            horizontalInset={SIDE_PADDING * 2}
            testID="chunk-board"
          />
        </View>
        <View
          style={[
            styles.about,
            { backgroundColor: colors.card, borderColor: colors.panelBorder },
          ]}
          testID="chunk-about"
        >
          <Text
            style={[styles.status, { color: colors.mutedForeground }]}
            testID="chunk-status"
          >
            {chunkStatusLabel(t, chunk.status)}
          </Text>
          {/* Plain text on purpose: no Markdown, no link detection. */}
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.foreground }]}
          >
            {chunk.title}
          </Text>
          {chunk.description ? (
            <Text
              style={[styles.description, { color: colors.foreground }]}
              testID="chunk-description"
            >
              {chunk.description}
            </Text>
          ) : null}
          {feedback !== null ? (
            <Text
              style={[styles.note, { color: colors.mutedForeground }]}
              testID="chunk-feedback-wanted"
            >
              {feedback}
            </Text>
          ) : null}
          {chunk.self && !chunk.checked ? (
            <Text
              style={[styles.note, { color: colors.mutedForeground }]}
              testID="chunk-in-review"
            >
              {t("chunks.detail.inReviewNote")}
            </Text>
          ) : null}
          <View style={styles.authorLine}>
            <MemberLink
              username={author ? author.username : null}
              name={authorName}
              accessibilityLabel={`${authorName}, ${date}`}
              style={styles.author}
              testID={author ? "chunk-author" : undefined}
            >
              <MemberAvatar
                key={avatarUrl ?? ""}
                url={avatarUrl}
                size={AVATAR_SIZE}
              />
              <View style={styles.authorText}>
                <Text
                  style={[styles.name, { color: colors.foreground }]}
                  numberOfLines={2}
                >
                  {authorName}
                </Text>
                <Text style={[styles.date, { color: colors.mutedForeground }]}>
                  {date}
                </Text>
              </View>
            </MemberLink>
            {author ? (
              <MoreButton
                onPress={() =>
                  comments.list.onActions({
                    userId: author.userId,
                    name: authorName,
                    reportTarget: { targetType: "chunk", targetId: chunk.id },
                  })
                }
                accessibilityLabel={t("leaderboard.actionsFor", {
                  name: authorName,
                })}
                testID="chunk-actions"
              />
            ) : null}
          </View>
          <LikeToggle
            target={{ kind: "chunk", slug: chunk.slug }}
            likeCount={chunk.likeCount}
            testID="chunk-like"
          />
        </View>

        {isDraft ? (
          <ListSection
            footer={
              chunk.self
                ? t("chunks.detail.editRequestsOwnerFooter")
                : t("chunks.detail.editRequestsFooter")
            }
          >
            {chunk.self ? (
              <ListRow
                title={t("chunks.detail.editRequests")}
                leading={<ListIcon ionicon="git-pull-request-outline" />}
                value={String(chunk.pendingEditRequestCount)}
                onPress={() =>
                  router.push({
                    pathname: "/chunks/[slug]/edit-requests",
                    params: { slug: chunk.slug },
                  })
                }
                testID="chunk-edit-requests"
              />
            ) : chunk.pendingEditRequestCount > 0 ? (
              <ListRow
                title={t("chunks.detail.ownEditRequest")}
                leading={<ListIcon ionicon="git-pull-request-outline" />}
                onPress={() =>
                  router.push({
                    pathname: "/chunks/[slug]/edit-requests",
                    params: { slug: chunk.slug },
                  })
                }
                testID="chunk-own-edit-request"
              />
            ) : (
              <ListRow
                title={t("chunks.detail.suggest")}
                leading={<ListIcon ionicon="create-outline" />}
                onPress={() =>
                  router.push({
                    pathname: "/chunks/[slug]/suggest",
                    params: { slug: chunk.slug },
                  })
                }
                testID="chunk-suggest"
              />
            )}
          </ListSection>
        ) : null}

        {chunk.self ? (
          <View style={styles.ownerActions}>
            {isDraft ? (
              <>
                <Button
                  title={t("chunks.detail.edit")}
                  variant="outline"
                  fullWidth
                  onPress={() =>
                    router.push({
                      pathname: "/chunks/[slug]/edit",
                      params: { slug: chunk.slug },
                    })
                  }
                  disabled={busy !== null}
                  testID="chunk-edit"
                />
                <Button
                  title={t("chunks.detail.publish")}
                  variant="outline"
                  fullWidth
                  onPress={publish}
                  loading={busy === "publish"}
                  disabled={busy === "delete"}
                  testID="chunk-publish"
                />
              </>
            ) : (
              <Text style={[styles.note, { color: colors.mutedForeground }]}>
                {t("chunks.detail.lockedNote")}
              </Text>
            )}
            <Button
              title={t("chunks.detail.delete")}
              variant="ghost"
              fullWidth
              onPress={remove}
              loading={busy === "delete"}
              disabled={busy === "publish"}
              textStyle={{ color: colors.destructive }}
              testID="chunk-delete"
            />
          </View>
        ) : null}

        {chunk.problems.length > 0 ? (
          <ListSection title={t("chunks.detail.problems")} collection>
            {chunk.problems.map((problem) => (
              <ListRow
                key={`${problem.kind}-${problem.id}`}
                leading={<BoardThumb fen={problem.fen} />}
                title={problem.title}
                // chunks.detail.problemKinds.{puzzle,memoryPosition}
                subtitle={t(`chunks.detail.problemKinds.${problem.kind}`)}
                onPress={() =>
                  router.push({
                    pathname: `${OWN_PROBLEM_ROUTES[problem.kind].practice}/[id]`,
                    params: { id: problem.id, title: problem.title },
                  })
                }
                testID={`chunk-problem-${problem.id}`}
              />
            ))}
          </ListSection>
        ) : null}

        {chunk.games.length > 0 ? (
          <ListSection title={t("chunks.detail.games")}>
            {chunk.games.map((game) => (
              <SharedGameRow
                key={game.id}
                game={game}
                selfAvatarUrl={selfAvatarUrl}
              />
            ))}
          </ListSection>
        ) : null}

        <TopicComments
          topic={commentTopic}
          {...comments.list}
          focusCommentId={focusCommentId}
          scrollIntoView={scrollIntoView}
        />
      </ScrollView>
      <TopicCommentOverlays
        topic={commentTopic}
        controller={overlays}
        leaving={left}
      />
      <ScreenNoticeSnackbar leaving={left} />
    </Screen>
  );
}

const AVATAR_SIZE = 32;

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  message: {
    padding: spacing.md,
  },
  messageBody: {
    alignItems: "center",
    gap: spacing.md,
  },
  messageText: {
    fontSize: fontSize.md,
    lineHeight: 22,
    textAlign: "center",
  },
  content: {
    padding: SIDE_PADDING,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  board: {
    alignItems: "center",
  },
  // A flat panel like a published game's.
  about: {
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    gap: spacing.sm,
  },
  status: {
    fontSize: fontSize.sm,
    lineHeight: 18,
    fontWeight: fontWeight.medium,
  },
  title: {
    fontSize: fontSize.lg,
    lineHeight: 24,
    fontWeight: fontWeight.semibold,
  },
  description: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
  note: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  authorLine: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
  },
  // The avatar, name and date: one button that opens the author's profile.
  author: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    minHeight: touchTarget.actionSize,
    borderRadius: borderRadius.md,
  },
  authorText: {
    flexShrink: 1,
  },
  name: {
    fontSize: fontSize.md,
    lineHeight: 20,
    fontWeight: fontWeight.medium,
  },
  date: {
    fontSize: fontSize.sm,
    lineHeight: 18,
  },
  ownerActions: {
    gap: spacing.sm,
  },
});
