import { useMemo, useState } from "react";
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  MOBILE_OPENING_CATEGORIES,
  type MobileOpeningCategory,
} from "@blindfold-chess/features/mobile-api";

import { hasUsername } from "../../auth/membership";
import { useAuth } from "../../auth/use-auth";
import {
  FilterChips,
  ListRow,
  ListSection,
  Screen,
  SegmentedControl,
  SkeletonListSection,
} from "../../components";
import { OpeningRow } from "../../features/topics/OpeningRow";
import { SquarePickerBoard } from "../../features/topics/SquarePickerBoard";
import {
  TopicPostOverlays,
  TopicPostRows,
  TopicPostsSignUpOffer,
  useTopicPostsController,
} from "../../features/topics/TopicPostsList";
import {
  fetchOpenings,
  isOpeningList,
  type TopicPostsSource,
} from "../../features/topics/topics-api";
import { useTopicPosts } from "../../features/topics/use-topic-posts";
import { useCachedResource } from "../../lib/cached-resource";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";
import { fontSize, spacing, useTheme } from "../../theme";

const SIDES = ["recent", "squares", "openings"] as const;
type Side = (typeof SIDES)[number];

const RECENT: TopicPostsSource = { kind: "recent" };

/** Placeholder rows while the openings first load: about a screenful. */
const OPENING_SKELETON_ROWS = 8;

/**
 * Topics (トピック, the web's `/topics`): what members write about the
 * squares of the board and about openings. Pushed on the root stack from
 * My Page.
 *
 * @description
 * One screen with three sides, switched at the top, where the web has a
 * landing page and a page per category:
 *
 * - **Recent**: the newest posts under every square and opening, each
 *   named by its topic. Other members' text, so it is for a signed-in
 *   member with a username; anyone else is offered an account in its place
 *   (`TopicPostsSignUpOffer`) and nothing is asked of the server.
 * - **Squares**: a board to choose a square from; a tap opens that square's
 *   posts (`app/topics/squares/[square].tsx`).
 * - **Openings**: the operator's list, narrowed by the first move's square
 *   and by category with two rows of chips, each row an "All" first; a row
 *   opens the opening (`app/topics/openings/[slug].tsx`).
 *
 * The board and the openings are no member's content and are open to
 * everyone, signed out too. The openings are a public read shown at once
 * from its last answer (`useCachedResource`); the posts are never kept on
 * the device and are read again whenever the screen regains the focus.
 *
 * Chunks, the web's third category, are not here.
 */
export default function TopicsScreen() {
  // Keys here: topics.sides.{recent,squares,openings}
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const auth = useAuth();
  const isMember = hasUsername(auth);
  const [side, setSide] = useState<Side>("recent");
  const controller = useTopicPostsController();
  const recent = useTopicPosts(RECENT, isMember && side === "recent");
  const pullToRefresh = usePullToRefresh(recent.reload);

  return (
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          side === "recent" && isMember ? (
            <RefreshControl {...pullToRefresh} />
          ) : undefined
        }
      >
        <SegmentedControl
          options={SIDES.map((value) => ({
            value,
            label: t(`topics.sides.${value}`),
          }))}
          value={side}
          onChange={setSide}
          testIDPrefix="topics-side-"
        />
        {side === "recent" ? (
          auth.status === "loading" ? null : !isMember ||
            recent.state.status === "signUp" ? (
            <TopicPostsSignUpOffer />
          ) : (
            <TopicPostRows
              list={recent}
              controller={controller}
              emptyTitle={t("topics.empty")}
              showTopic
            />
          )
        ) : side === "squares" ? (
          <>
            <Text style={[styles.lead, { color: colors.mutedForeground }]}>
              {t("topics.squaresLead")}
            </Text>
            <SquarePickerBoard
              onSelect={(square) =>
                router.push({
                  pathname: "/topics/squares/[square]",
                  params: { square },
                })
              }
            />
          </>
        ) : (
          <OpeningsSide />
        )}
      </ScrollView>
      <TopicPostOverlays
        controller={controller}
        onChanged={() => void recent.reload()}
      />
    </Screen>
  );
}

const ALL = "all";

/**
 * The openings, narrowed by two rows of chips. The first-move chips are the
 * squares the listed openings start on, in the list's order, so a square
 * no opening starts on is never offered.
 */
function OpeningsSide() {
  // Keys here: topics.openings.categories.{open,semi-open,closed,indian,flank,other}
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const locale = i18n.language;
  const { state } = useCachedResource(
    `topic-openings:${locale}`,
    () => fetchOpenings(locale),
    isOpeningList,
  );
  const [firstMove, setFirstMove] = useState(ALL);
  const [category, setCategory] = useState<MobileOpeningCategory | typeof ALL>(
    ALL,
  );
  const openings = state.status === "ready" ? state.value : null;
  const firstMoves = useMemo(
    () => [...new Set((openings ?? []).map((o) => o.firstMoveSquare))],
    [openings],
  );

  if (state.status === "loading") {
    return <SkeletonListSection rows={OPENING_SKELETON_ROWS} subtitle />;
  }
  if (openings === null) {
    return (
      <ListSection>
        <ListRow title={t("topics.openings.loadFailed")} />
      </ListSection>
    );
  }
  const shown = openings.filter(
    (o) =>
      (firstMove === ALL || o.firstMoveSquare === firstMove) &&
      (category === ALL || o.category === category),
  );

  return (
    <>
      <View style={styles.chips}>
        <FilterChips
          options={[
            { value: ALL, label: t("topics.openings.allFirstMoves") },
            ...firstMoves.map((square) => ({
              value: square,
              label: t("topics.openings.firstMove", { square }),
            })),
          ]}
          selected={firstMove}
          onSelect={setFirstMove}
          accessibilityLabel={t("topics.openings.firstMoveLabel")}
          testID="openings-first-move"
        />
      </View>
      <View style={styles.chips}>
        <FilterChips
          options={[
            { value: ALL, label: t("topics.openings.allCategories") },
            ...MOBILE_OPENING_CATEGORIES.map((c) => ({
              value: c,
              label: t(`topics.openings.categories.${c}`),
            })),
          ]}
          selected={category}
          onSelect={(value) =>
            setCategory(
              MOBILE_OPENING_CATEGORIES.find((c) => c === value) ?? ALL,
            )
          }
          accessibilityLabel={t("topics.openings.categoryLabel")}
          testID="openings-category"
        />
      </View>
      <ListSection>
        {shown.length === 0 ? (
          <ListRow
            title={t("topics.openings.noMatch")}
            testID="openings-empty"
          />
        ) : (
          shown.map((opening) => (
            <OpeningRow
              key={opening.slug}
              opening={opening}
              onPress={() =>
                router.push({
                  pathname: "/topics/openings/[slug]",
                  params: { slug: opening.slug, name: opening.name },
                })
              }
            />
          ))
        )}
      </ListSection>
    </>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  lead: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  // Cancels the screen's side padding: the chips scroll under its edges and
  // line up with the content at rest (`FilterChips`).
  chips: {
    marginHorizontal: -spacing.md,
  },
});
