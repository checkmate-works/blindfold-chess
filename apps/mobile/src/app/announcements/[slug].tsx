import { useFetchedRecord } from "../../lib/use-fetched-record";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useLocalSearchParams } from "expo-router";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { Screen } from "../../components";
import { AnnouncementComments } from "../../features/announcements/AnnouncementComments";
import {
  CommentComposerSheet,
  type CommentComposeTarget,
} from "../../features/announcements/CommentComposerSheet";
import {
  fetchAnnouncement,
  formatAnnouncementDate,
} from "../../features/announcements/announcements-api";
import { MarkdownView } from "../../features/learn/MarkdownView";
import { LikeToggle } from "../../features/likes/LikeButton";
import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../../features/moderation";
import { markNotificationsRead } from "../../features/notifications/notifications-api";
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
 * (`AnnouncementComments`) and writes them in `CommentComposerSheet`; once
 * one is stored the list is read again. Report and Block on a comment open
 * `PlayerActionsSheet`, drawn with its `ModerationSnackbar` last in the
 * screen's outermost view, where the snackbar has to be. Both sheets are
 * drawn outside the scrolling body. The screen keeps
 * what was blocked or reported here for as long as it is open, so a comment
 * goes from the list at once rather than at the next reading; a block's
 * Undo brings its author's comments back. The server leaves both out of
 * every later reading, so nothing needs to outlive the screen.
 */
export default function AnnouncementScreen() {
  const { slug, title } = useLocalSearchParams<{
    slug: string;
    title?: string;
  }>();
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  const { state: announcement, loaded } = useFetchedRecord(
    `${slug ?? ""}\n${i18n.language}`,
    () => fetchAnnouncement(slug ?? "", i18n.language),
  );
  const signedIn = useAuth().status === "signedIn";
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  const [composing, setComposing] = useState<CommentComposeTarget | null>(null);
  const [commentsRefreshKey, setCommentsRefreshKey] = useState(0);
  const [blockedUserIds, setBlockedUserIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [reportedIds, setReportedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const loadedSlug = loaded?.slug;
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
        <ScrollView contentContainerStyle={styles.content}>
          <Text
            accessibilityRole="header"
            style={[styles.title, { color: colors.foreground }]}
          >
            {loaded.title}
          </Text>
          <Text style={[styles.date, { color: colors.mutedForeground }]}>
            {formatAnnouncementDate(loaded.publishedAt, i18n.language)}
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
          <AnnouncementComments
            slug={loaded.slug}
            hidden={{ blockedUserIds, reportedIds }}
            onActions={setActionsFor}
            onCompose={setComposing}
            refreshKey={commentsRefreshKey}
          />
        </ScrollView>
      )}
      {loaded !== null && (
        <CommentComposerSheet
          slug={loaded.slug}
          target={composing}
          onClose={() => setComposing(null)}
          onPosted={() => setCommentsRefreshKey((key) => key + 1)}
        />
      )}
      <PlayerActionsSheet
        player={actionsFor}
        onClose={() => setActionsFor(null)}
        onBlocked={(userId) =>
          setBlockedUserIds((ids) => new Set(ids).add(userId))
        }
        onUnblocked={(userId) =>
          setBlockedUserIds((ids) => {
            const next = new Set(ids);
            next.delete(userId);
            return next;
          })
        }
        onReported={(commentId) =>
          setReportedIds((ids) => new Set(ids).add(commentId))
        }
      />
      <ModerationSnackbar />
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
