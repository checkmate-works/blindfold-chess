import { useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  MOBILE_TOPIC_POST_SORTS,
  type MobileTopicPostSort,
} from "@blindfold-chess/features/mobile-api";

import { hasUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import { FilterChips, ListIcon, ListRow, ListSection } from "../../components";
import { spacing } from "../../theme";
import {
  TopicPostRows,
  TopicPostsSignUpOffer,
  type TopicPostsController,
} from "./TopicPostsList";
import type { TopicKind, TopicPostsSource } from "./topics-api";
import { useTopicPosts, type TopicPostsList } from "./use-topic-posts";

/**
 * The posts of one topic and what a screen needs around them: the list
 * itself, read only for a member, and the chosen order.
 */
export function useTopicPostsSection(topicKind: TopicKind, topicKey: string) {
  const isMember = hasUsername(useAuth());
  const [sort, setSort] = useState<MobileTopicPostSort>("new");
  const source = useMemo<TopicPostsSource>(
    () => ({ kind: "topic", topicKind, topicKey, sort }),
    [topicKind, topicKey, sort],
  );
  const list = useTopicPosts(source, isMember && topicKey !== "");
  return { list, sort, setSort };
}

type Props = {
  list: TopicPostsList;
  sort: MobileTopicPostSort;
  onSort: (sort: MobileTopicPostSort) => void;
  controller: TopicPostsController;
  topicKind: TopicKind;
  topicKey: string;
  /** The square or the opening's name, for the composer's title. */
  topicLabel: string;
};

/**
 * One topic's posts under its board (a square's, an opening's): the row
 * that writes a post, the order chips and the rows.
 *
 * A signed-out player, or one without a username, is offered an account in
 * the section's place: the board above is public, what members wrote is
 * not. The write row stands above the list, in reach before a long one;
 * when the server says the viewer may not post now (an opening takes a
 * limited number of posts per member in a period) the row says so instead
 * of opening a form that would be refused.
 */
export function TopicPostsSection({
  list,
  sort,
  onSort,
  controller,
  topicKind,
  topicKey,
  topicLabel,
}: Props) {
  // Keys here: topics.sorts.{new,popular,active}
  const { t } = useTranslation();
  const auth = useAuth();
  if (auth.status === "loading") return null;
  if (!hasUsername(auth) || list.state.status === "signUp") {
    return <TopicPostsSignUpOffer />;
  }
  const canPost = list.state.status !== "loaded" || list.state.canPost;

  return (
    <View style={styles.root}>
      <ListSection title={t("topics.posts")}>
        <ListRow
          title={t("topics.post.write")}
          subtitle={canPost ? undefined : t("topics.post.limitReached")}
          leading={<ListIcon ionicon="create-outline" />}
          accessory="none"
          disabled={!canPost}
          onPress={() =>
            controller.compose({ kind: "new", topicKind, topicKey, topicLabel })
          }
          testID="topic-post-write"
        />
      </ListSection>
      <View style={styles.chips}>
        <FilterChips
          options={MOBILE_TOPIC_POST_SORTS.map((s) => ({
            value: s,
            label: t(`topics.sorts.${s}`),
          }))}
          selected={sort}
          onSelect={(value) => {
            const next = MOBILE_TOPIC_POST_SORTS.find((s) => s === value);
            if (next) onSort(next);
          }}
          accessibilityLabel={t("topics.sortLabel")}
          testID="topic-posts-sort"
        />
      </View>
      <TopicPostRows
        list={list}
        controller={controller}
        emptyTitle={t("topics.emptyTopic")}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    gap: spacing.md,
  },
  // Cancels the screen's side padding (`FilterChips`).
  chips: {
    marginHorizontal: -spacing.md,
  },
});
