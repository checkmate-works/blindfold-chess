import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { ListSection, Screen, SkeletonBlock } from "../../../components";
import { OpeningLineBoard } from "../../../features/topics/OpeningLineBoard";
import { OpeningRow } from "../../../features/topics/OpeningRow";
import {
  TopicPostOverlays,
  useTopicPostsController,
} from "../../../features/topics/TopicPostsList";
import {
  TopicPostsSection,
  useTopicPostsSection,
} from "../../../features/topics/TopicPostsSection";
import {
  fetchOpenings,
  isOpeningList,
} from "../../../features/topics/topics-api";
import { useCachedResource } from "../../../lib/cached-resource";
import { usePullToRefresh } from "../../../lib/use-pull-to-refresh";
import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";

/** The room the board holds while the openings first load. */
const BOARD_SKELETON_HEIGHT = 320;

/**
 * Opening topic (オープニングのトピック, the web's `/topics/openings/<slug>`):
 * one opening, its moves on a board, and what members wrote about it.
 * Pushed on the root stack from the openings list, a post's page or a
 * notification.
 *
 * @description
 * The opening comes from the operator's list the topics screen shows, read
 * through the same cache, so opened from that list it is drawn at once; the
 * header carries the name the list passed meanwhile. Under the name and the
 * ECO code the board steps through the moves (`OpeningLineBoard`), then the
 * opening it is a variation of and its own variations lead on as rows, and
 * last the posts (`TopicPostsSection`), each with its author's ratings.
 *
 * All but the posts is open to everyone. A slug the list does not hold
 * reads "not available".
 *
 * The web's "Repertoires" tab (members' repertoires that use the opening)
 * is not here.
 */
export default function OpeningTopicScreen() {
  const { slug = "", name } = useLocalSearchParams<{
    slug: string;
    name?: string;
  }>();
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const locale = i18n.language;
  const { state } = useCachedResource(
    `topic-openings:${locale}`,
    () => fetchOpenings(locale),
    isOpeningList,
  );
  const openings = state.status === "ready" ? state.value : null;
  const opening = openings?.find((o) => o.slug === slug) ?? null;
  const controller = useTopicPostsController();
  const section = useTopicPostsSection("openings", opening ? slug : "");
  const pullToRefresh = usePullToRefresh(section.list.reload);
  const message =
    state.status === "failed"
      ? t("topics.openings.loadFailed")
      : (openings !== null && opening === null) ||
          section.list.state.status === "notFound"
        ? t("topics.notFound")
        : null;
  const related = opening
    ? (openings ?? []).filter(
        (o) => o.slug === opening.parentSlug || o.parentSlug === opening.slug,
      )
    : [];
  const open = (to: { slug: string; name: string }) =>
    router.push({ pathname: "/topics/openings/[slug]", params: to });

  return (
    <Screen edges={["bottom"]}>
      <Stack.Screen
        options={{ title: opening?.name ?? name ?? t("topics.openings.title") }}
      />
      {message !== null ? (
        <View style={styles.center}>
          <Text
            style={[styles.message, { color: colors.foreground }]}
            testID="topic-message"
          >
            {message}
          </Text>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl {...pullToRefresh} />}
        >
          {opening === null ? (
            <SkeletonBlock width="100%" height={BOARD_SKELETON_HEIGHT} />
          ) : (
            <>
              <View>
                <Text
                  accessibilityRole="header"
                  style={[styles.name, { color: colors.foreground }]}
                >
                  {opening.name}
                </Text>
                <Text style={[styles.eco, { color: colors.mutedForeground }]}>
                  {t("topics.openings.eco", { code: opening.ecoCode })}
                </Text>
              </View>
              <OpeningLineBoard key={opening.slug} pgn={opening.pgn} />
              {related.length > 0 ? (
                <ListSection title={t("topics.openings.related")}>
                  {related.map((o) => (
                    <OpeningRow
                      key={o.slug}
                      opening={o}
                      onPress={() => open({ slug: o.slug, name: o.name })}
                    />
                  ))}
                </ListSection>
              ) : null}
              <TopicPostsSection
                list={section.list}
                sort={section.sort}
                onSort={section.setSort}
                controller={controller}
                topicKind="openings"
                topicKey={slug}
                topicLabel={opening.name}
              />
            </>
          )}
        </ScrollView>
      )}
      <TopicPostOverlays
        controller={controller}
        onChanged={() => void section.list.reload()}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.lg,
  },
  name: {
    fontSize: fontSize.xl,
    fontWeight: fontWeight.bold,
  },
  eco: {
    fontSize: fontSize.sm,
    marginTop: spacing.xs,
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
