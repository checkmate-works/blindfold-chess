import Ionicons from "@expo/vector-icons/Ionicons";
import { useCallback } from "react";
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

import {
  BoardThumb,
  Button,
  EXTERNAL_LINK_ICON,
  ListRow,
} from "../../components";
import { LIST_FOOTNOTE_LINE } from "../../components/Skeleton";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";
import { openWebPage } from "../../lib/web-pages";
import { formatLocalDate } from "../../lib/format-local-date";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import {
  OWN_PROBLEM_ROUTES,
  fetchOwnProblems,
  type OwnProblem,
  type OwnProblemKind,
} from "./own-problems-api";
import { ProblemListSections } from "../problem-list/ProblemListSections";
import { usePagedProblems } from "../problem-list/use-paged-problems";

/**
 * The problems of one kind the viewer has published (the web's
 * `/mypage/problems/puzzles` and `/mypage/problems/memory`), newest first,
 * each opening its page in the app. The whole content of the two `mine`
 * routes, inside the `Screen` each of them draws.
 *
 * @description
 * A row is the featured lists' row (`BoardThumb`, the title, the side to
 * move) with what its author looks for added: when it was published and how
 * many likes and comments it has. The side to move is left out for position
 * memory, as on the problem's page: the task is only to recall the position.
 *
 * The app has no screen to create or edit a problem, so the footer says
 * where that is done, and a member with none is given the way there.
 */
export function OwnProblemsList({ kind }: { kind: OwnProblemKind }) {
  // Keys here: ownProblems.puzzle.{footer,title,empty,emptyMessage,create},
  // ownProblems.memoryPosition.{footer,title,empty,emptyMessage,create}
  const { t } = useTranslation();
  const fetchPage = useCallback(
    (page: number) => fetchOwnProblems(kind, page),
    [kind],
  );
  const list = usePagedProblems(fetchPage);
  const { state } = list;
  const pullToRefresh = usePullToRefresh(list.reload);
  const empty = state.status === "loaded" && state.problems.length === 0;

  return (
    <ScrollView
      contentContainerStyle={[styles.content, empty && styles.emptyContent]}
      refreshControl={<RefreshControl {...pullToRefresh} />}
    >
      <ProblemListSections
        list={list}
        renderRow={(problem) => (
          <OwnProblemRow key={problem.id} kind={kind} problem={problem} />
        )}
        empty={<NoProblems kind={kind} />}
        subtitle
        footnote
        footer={t(`ownProblems.${kind}.footer`)}
        testID="own-problems"
      />
    </ScrollView>
  );
}

function OwnProblemRow({
  kind,
  problem,
}: {
  kind: OwnProblemKind;
  problem: OwnProblem;
}) {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const date = formatLocalDate(problem.createdAt, i18n.language);
  const side = isBlackToMoveFromFen(problem.fen)
    ? t("puzzle.blackToMove")
    : t("puzzle.whiteToMove");
  const subtitle = kind === "puzzle" ? `${side} · ${date}` : date;

  return (
    <ListRow
      leading={<BoardThumb fen={problem.fen} />}
      title={problem.title}
      subtitle={subtitle}
      footnote={
        <View style={styles.counts}>
          <Count icon="heart-outline" count={problem.likeCount} />
          <Count icon="chatbubble-outline" count={problem.commentCount} />
        </View>
      }
      accessibilityLabel={[
        problem.title,
        subtitle,
        t("ownProblems.likes", { count: problem.likeCount }),
        t("ownProblems.comments", { count: problem.commentCount }),
      ].join(". ")}
      onPress={() =>
        router.push({
          pathname: `${OWN_PROBLEM_ROUTES[kind].practice}/[id]`,
          params: { id: problem.id, title: problem.title },
        })
      }
      testID={`own-problem-${problem.id}`}
    />
  );
}

function Count({
  icon,
  count,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  count: number;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.count}>
      <Ionicons name={icon} size={14} color={colors.mutedForeground} />
      <Text style={[styles.countText, { color: colors.mutedForeground }]}>
        {count}
      </Text>
    </View>
  );
}

function NoProblems({ kind }: { kind: OwnProblemKind }) {
  const { t, i18n } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.empty} testID="own-problems-empty">
      <Text
        style={[styles.emptyTitle, { color: colors.foreground }]}
        accessibilityRole="header"
      >
        {t(`ownProblems.${kind}.empty`)}
      </Text>
      <Text style={[styles.emptyMessage, { color: colors.mutedForeground }]}>
        {t(`ownProblems.${kind}.emptyMessage`)}
      </Text>
      <Button
        title={t(`ownProblems.${kind}.create`)}
        variant="secondary"
        trailingIcon={EXTERNAL_LINK_ICON}
        onPress={() =>
          openWebPage(`${OWN_PROBLEM_ROUTES[kind].practice}/new`, i18n.language)
        }
        style={styles.emptyButton}
        testID="own-problems-create"
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    paddingBottom: spacing.xxl,
    gap: spacing.md,
  },
  emptyContent: {
    flexGrow: 1,
    justifyContent: "center",
  },
  counts: {
    flexDirection: "row",
    gap: 14,
  },
  count: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
  },
  countText: {
    fontSize: 13,
    lineHeight: LIST_FOOTNOTE_LINE,
    fontVariant: ["tabular-nums"],
  },
  empty: {
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
  },
  emptyTitle: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.bold,
    textAlign: "center",
  },
  emptyMessage: {
    fontSize: fontSize.sm,
    lineHeight: 22,
    textAlign: "center",
  },
  emptyButton: {
    marginTop: spacing.sm,
  },
});
