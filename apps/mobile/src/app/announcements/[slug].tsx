import { useFetchedRecord } from "../../lib/use-fetched-record";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useMemo } from "react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { Screen } from "../../components";
import { fetchAnnouncement } from "../../features/announcements/announcements-api";
import { MarkdownView } from "../../features/learn/MarkdownView";
import { LikeToggle } from "../../features/likes/LikeButton";
import { markNotificationsRead } from "../../features/notifications/notifications-api";
import {
  TopicCommentOverlays,
  useTopicCommentsController,
} from "../../features/topic-comments/TopicCommentOverlays";
import { TopicComments } from "../../features/topic-comments/TopicComments";
import { announcementCommentTopic } from "../../features/topic-comments/topic-comments-api";
import { formatLocalDate } from "../../lib/format-local-date";
import { useScrollIntoView } from "../../lib/use-scroll-into-view";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";

/**
 * One announcement (the web's `/announcements/<slug>`): the title, the date
 * and the body, rendered natively like a learn article, then the web's
 * heart with the total (signed out, a press opens the sign-in prompt). The
 * header shows the title the list passed while the body loads.
 *
 * Once the body is in, a signed-in reader's notification of it is marked
 * read, however they came here (the notifications list, home's section or
 * the full list), so the home bell's dot does not wait on something already
 * read. A failed mark is left for the next opening.
 *
 * Under the like, a signed-in member with a username sees the comments
 * (`TopicComments`, the list every topic's comments are drawn with), likes
 * them, and writes, edits and deletes their own; Report and Block are on
 * every other member's comment. The sheets all of that opens are
 * `TopicCommentOverlays`, drawn last in the screen's outermost view,
 * outside the scrolling body. A notification about a comment opens the
 * screen on it, as `?comment=<id>`.
 */
export default function AnnouncementScreen() {
  const { slug, title, comment } = useLocalSearchParams<{
    slug: string;
    title?: string;
    comment?: string;
  }>();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { state: announcement, loaded } = useFetchedRecord(
    `${slug ?? ""}\n${i18n.language}`,
    () => fetchAnnouncement(slug ?? "", i18n.language),
  );
  const signedIn = useAuth().status === "signedIn";
  const comments = useTopicCommentsController();
  const { scrollRef, onScrollViewLayout, scrollIntoView } = useScrollIntoView();
  const loadedSlug = loaded?.slug;
  const commentTopic = useMemo(
    () =>
      loadedSlug === undefined
        ? null
        : announcementCommentTopic(loadedSlug, i18n.language),
    [loadedSlug, i18n.language],
  );
  useEffect(() => {
    if (signedIn && loadedSlug !== undefined) {
      void markNotificationsRead({ slug: loadedSlug });
    }
  }, [signedIn, loadedSlug]);

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{
          title: loaded?.title ?? title ?? t("announcements.title"),
        }}
      />
      {loaded === null ? (
        <View style={styles.center}>
          {announcement === null ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : (
            <Text style={{ color: colors.foreground }}>
              {announcement === "notFound"
                ? t("announcements.notFound")
                : t("announcements.loadFailed")}
            </Text>
          )}
        </View>
      ) : (
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          onLayout={onScrollViewLayout}
        >
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.foreground }]}
          >
            {loaded.title}
          </Text>
          <Text style={[styles.date, { color: colors.mutedForeground }]}>
            {formatLocalDate(loaded.publishedAt, i18n.language)}
          </Text>
          <MarkdownView source={loaded.content} />
          <View style={styles.like}>
            <LikeToggle
              target={{
                kind: "announcement",
                slug: loaded.slug,
                locale: i18n.language,
              }}
              likeCount={loaded.likeCount}
              testID="announcement-like"
            />
          </View>
          {commentTopic !== null && (
            <TopicComments
              topic={commentTopic}
              {...comments.list}
              focusCommentId={comment}
              scrollIntoView={scrollIntoView}
            />
          )}
        </ScrollView>
      )}
      <TopicCommentOverlays topic={commentTopic} controller={comments} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.lg,
  },
  content: {
    padding: spacing.lg,
    paddingBottom: spacing.xxl,
  },
  title: {
    fontSize: fontSize.xxl,
    fontWeight: fontWeight.bold,
  },
  like: {
    marginTop: spacing.lg,
  },
  date: {
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
    marginBottom: spacing.md,
  },
});
