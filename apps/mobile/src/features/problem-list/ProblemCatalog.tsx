import { Children, useCallback, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  MOBILE_PROBLEM_SORTS,
  type MobileProblemSort,
} from "@blindfold-chess/features/mobile-api";

import { FilterChips, ListRow, LoadMoreRow } from "../../components";
import { spacing, useTheme } from "../../theme";
import { FeedRowSkeleton } from "../feed/FeedRowSkeleton";
import { setContentLike } from "../likes/likes-api";
import { useLikePress } from "../likes/use-like-press";
import { usePagedProblems, type PagedProblems } from "./use-paged-problems";
import type { OwnProblemKind } from "../own-problems/own-problems-api";
import { ProblemCatalogRow } from "./ProblemCatalogRow";
import {
  fetchProblemCatalog,
  type CatalogProblem,
} from "./problem-catalog-api";

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 4;

/** What differs between the lists of the two kinds: the words and the test ids. */
const KINDS = {
  puzzle: { words: "puzzle", testID: "puzzles" },
  memoryPosition: { words: "positionMemory", testID: "memory-positions" },
} as const satisfies Record<OwnProblemKind, { words: string; testID: string }>;

export type ProblemCatalogState = {
  readonly kind: OwnProblemKind;
  readonly list: PagedProblems<CatalogProblem>;
  readonly sort: MobileProblemSort;
  readonly setSort: (sort: MobileProblemSort) => void;
};

/**
 * The problems of `kind` members submitted and the order they are shown in, newest
 * first until another is chosen. One list per order, kept, so that a chip
 * tapped again draws what it showed at once; only the one shown is read.
 * `enabled` is whether the viewer may see them (a member with a username).
 */
export function useProblemCatalog(
  kind: OwnProblemKind,
  enabled: boolean,
): ProblemCatalogState {
  const [sort, setSort] = useState<MobileProblemSort>("new");
  const lists = {
    new: usePagedProblems(
      useCallback(
        (page: number) => fetchProblemCatalog(kind, "new", page),
        [kind],
      ),
      enabled && sort === "new",
    ),
    popular: usePagedProblems(
      useCallback(
        (page: number) => fetchProblemCatalog(kind, "popular", page),
        [kind],
      ),
      enabled && sort === "popular",
    ),
    active: usePagedProblems(
      useCallback(
        (page: number) => fetchProblemCatalog(kind, "active", page),
        [kind],
      ),
      enabled && sort === "active",
    ),
  };
  return { kind, list: lists[sort], sort, setSort };
}

/**
 * The list itself, as on the web: the order chips (the web's select) and the
 * cards with a line between them, from edge to edge and in no panel, then
 * "Load more". A failure with nothing to show is one row that tries again.
 */
export function ProblemCatalog({
  kind,
  list,
  sort,
  setSort,
}: ProblemCatalogState) {
  // problemList.sorts.{new,popular,active}
  const { t } = useTranslation();
  const { words, testID } = KINDS[kind];
  return (
    <View style={styles.root}>
      <FilterChips
        options={MOBILE_PROBLEM_SORTS.map((s) => ({
          value: s,
          label: t(`problemList.sorts.${s}`),
        }))}
        selected={sort}
        onSelect={(value) => {
          const next = MOBILE_PROBLEM_SORTS.find((s) => s === value);
          if (next) setSort(next);
        }}
        accessibilityLabel={t(`${words}.list.sortLabel`)}
        testID={`${testID}-sort`}
      />
      <View>
        <ProblemRows kind={kind} list={list} />
      </View>
    </View>
  );
}

function ProblemRows({
  kind,
  list,
}: Pick<ProblemCatalogState, "kind" | "list">) {
  const { t } = useTranslation();
  const { words, testID } = KINDS[kind];
  const { state, reload, loadMore, updateRow } = list;
  const pressLike = useLikePress();
  const like = (problem: CatalogProblem) =>
    pressLike(
      problem,
      (want) => setContentLike({ kind, id: problem.id }, want),
      (liked, likeCount) => updateRow(problem.id, { liked, likeCount }),
    );

  if (state.status === "loading") {
    return (
      <Lined>
        {Array.from({ length: SKELETON_ROWS }, (_, i) => (
          <FeedRowSkeleton key={i} index={i} />
        ))}
      </Lined>
    );
  }
  if (state.status === "failed") {
    return (
      <Lined>
        <ListRow
          title={t("problemList.loadFailed")}
          subtitle={t("problemList.tapToRetry")}
          accessory="none"
          onPress={() => void reload()}
          testID={`${testID}-failed`}
        />
      </Lined>
    );
  }
  return (
    <Lined>
      {state.problems.length === 0 && !state.hasMore ? (
        <ListRow title={t(`${words}.list.empty`)} testID={`${testID}-empty`} />
      ) : (
        state.problems.map((problem) => (
          <ProblemCatalogRow
            key={problem.id}
            kind={kind}
            problem={problem}
            onLike={like}
          />
        ))
      )}
      {state.hasMore ? (
        <LoadMoreRow
          key="more"
          more={state.more}
          onPress={() => void loadMore()}
          testID={`${testID}-more`}
        />
      ) : null}
    </Lined>
  );
}

/** The rows, a line under each: the timeline's line, whose cards these are. */
function Lined({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return Children.map(children, (child) =>
    child === null ? null : (
      <View style={[styles.item, { borderBottomColor: colors.border }]}>
        {child}
      </View>
    ),
  );
}

const styles = StyleSheet.create({
  // Cancels the screen's side padding: the chips scroll under its edges, and
  // the cards bring a padding of their own.
  root: {
    marginHorizontal: -spacing.md,
    gap: spacing.xs,
  },
  item: {
    borderBottomWidth: 1,
  },
});
