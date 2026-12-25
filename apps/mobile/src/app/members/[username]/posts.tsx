import { useMemo } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";

import { hasUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import { Screen } from "../../../components";
import {
  TopicPostOverlays,
  TopicPostRows,
  TopicPostsSignUpOffer,
  useTopicPostsController,
} from "../../../features/topics/TopicPostsList";
import type { TopicPostsSource } from "../../../features/topics/topics-api";
import { useTopicPosts } from "../../../features/topics/use-topic-posts";
import { usePullToRefresh } from "../../../lib/use-pull-to-refresh";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * Member's posts (メンバーの投稿): every post one member wrote under a square
 * or an opening, newest first, a page of 20 at a time, each named by its
 * topic and opening its page. Pushed on the root stack as
 * `/members/<username>/posts` from the "Posts" row on the member's profile.
 *
 * @description
 * A screen of its own, as the member's published games have, where the web
 * has a tab: the app's profile is one short page. The rows leave the author
 * out, who is the same on every one and whose profile is the screen
 * underneath.
 *
 * What the server sends is what any list of posts would show the viewer of
 * this member, so the same rules hold: signed-in members with a username
 * only, each row with its "⋯" (Report names the post, Block its author). A
 * member the viewer may not be shown reads "not available", as on the
 * profile; after a block made here the rows go at once.
 */
export default function MemberPostsScreen() {
  const { username = "" } = useLocalSearchParams<{ username: string }>();
  const { t } = useTranslation();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember = hasUsername(auth);
  const source = useMemo<TopicPostsSource>(
    () => ({ kind: "member", username }),
    [username],
  );
  const list = useTopicPosts(source, isMember);
  const controller = useTopicPostsController();
  const pullToRefresh = usePullToRefresh(list.reload);

  return (
    <Screen edges={["bottom"]}>
      {list.state.status === "notFound" ? (
        <View style={styles.center}>
          <Text
            style={[styles.message, { color: colors.foreground }]}
            testID="member-posts-message"
          >
            {t("memberProfile.notFound")}
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={
            isMember ? <RefreshControl {...pullToRefresh} /> : undefined
          }
        >
          {auth.status === "loading" ? null : !isMember ||
            list.state.status === "signUp" ? (
            <TopicPostsSignUpOffer />
          ) : (
            <TopicPostRows
              list={list}
              controller={controller}
              emptyTitle={t("topics.emptyMember")}
              showTopic
              showAuthor={false}
            />
          )}
        </ScrollView>
      )}
      <TopicPostOverlays
        controller={controller}
        onChanged={() => void list.reload()}
      />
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
