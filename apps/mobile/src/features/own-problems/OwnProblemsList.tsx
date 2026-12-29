import Ionicons from "@react-native-vector-icons/ionicons";
import type { IoniconsIconName } from "@react-native-vector-icons/ionicons";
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
import type { PositionDraftKind } from "@blindfold-chess/features/position-draft";

import {
  BoardThumb,
  Button,
  ListIcon,
  ListRow,
  ListSection,
} from "../../components";
import { LIST_FOOTNOTE_LINE } from "../../components/Skeleton";
import { usePullToRefresh } from "../../lib/use-pull-to-refresh";
import { formatLocalDate } from "../../lib/format-local-date";
import { fontSize, fontWeight, spacing, useTheme } from "../../theme";
import {
  OWN_PROBLEM_ROUTES,
  fetchOwnProblems,
  type OwnProblem,
  type OwnProblemKind,
} from "./own-problems-api";
import { COMPOSE_KINDS } from "../position-compose/compose-kinds";
import { ProblemListSections } from "../problem-list/ProblemListSections";
import { usePagedProblems } from "../problem-list/use-paged-problems";

/** What the composer and the drafts call each kind. */
const COMPOSED_AS = {
  puzzle: "puzzle",
  memoryPosition: "memory",
} as const satisfies Record<OwnProblemKind, PositionDraftKind>;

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
 * Above the problems are the way to create one and to the drafts (from the
 * first frame, as they do not depend on the read), and a member with none is
 * given the button too. Once published a problem is edited and deleted on the
 * web, which the footer says.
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
      <WriteProblemSection kind={kind} />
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

function WriteProblemSection({ kind }: { kind: OwnProblemKind }) {
  // Keys here: puzzleCompose.entry.{create,createDescription},
  // memoryCompose.entry.{create,createDescription}
  const { words, routes } = COMPOSE_KINDS[COMPOSED_AS[kind]];
  const { t } = useTranslation();
  const router = useRouter();
  return (
    <ListSection>
      <ListRow
        title={t(`${words}.entry.create`)}
        subtitle={t(`${words}.entry.createDescription`)}
        leading={<ListIcon ionicon="create-outline" />}
        onPress={() => router.push(`${routes.compose}/position`)}
        testID="own-problems-new"
      />
      <ListRow
        title={t("positionCompose.entry.drafts")}
        leading={<ListIcon ionicon="document-text-outline" />}
        onPress={() => router.push(routes.drafts)}
        testID="own-problems-drafts"
      />
    </ListSection>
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

function Count({ icon, count }: { icon: IoniconsIconName; count: number }) {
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
  const { t } = useTranslation();
  const { colors } = useTheme();
  const router = useRouter();
  const { routes } = COMPOSE_KINDS[COMPOSED_AS[kind]];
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
        onPress={() => router.push(`${routes.compose}/position`)}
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
    flexGrow: 1,
    justifyContent: "center",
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
