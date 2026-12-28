import { Children, useCallback, useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  MOBILE_PUZZLE_SORTS,
  type MobilePuzzleSort,
} from "@blindfold-chess/features/mobile-api";

import { FilterChips, ListRow, LoadMoreRow } from "../../components";
import { spacing, useTheme } from "../../theme";
import { FeedRowSkeleton } from "../feed/FeedRowSkeleton";
import { setContentLike } from "../likes/likes-api";
import { useLikePress } from "../likes/use-like-press";
import {
  usePagedProblems,
  type PagedProblems,
} from "../problem-list/use-paged-problems";
import { PuzzleCatalogRow } from "./PuzzleCatalogRow";
import { fetchPuzzleCatalog, type CatalogPuzzle } from "./puzzles-api";

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 4;

export type PuzzleCatalogState = {
  readonly list: PagedProblems<CatalogPuzzle>;
  readonly sort: MobilePuzzleSort;
  readonly setSort: (sort: MobilePuzzleSort) => void;
};

/**
 * The puzzles members submitted and the order they are shown in, newest
 * first until another is chosen. One list per order, kept, so that a chip
 * tapped again draws what it showed at once; only the one shown is read.
 * `enabled` is whether the viewer may see them (a member with a username).
 */
export function usePuzzleCatalog(enabled: boolean): PuzzleCatalogState {
  const [sort, setSort] = useState<MobilePuzzleSort>("new");
  const lists = {
    new: usePagedProblems(
      useCallback((page: number) => fetchPuzzleCatalog("new", page), []),
      enabled && sort === "new",
    ),
    popular: usePagedProblems(
      useCallback((page: number) => fetchPuzzleCatalog("popular", page), []),
      enabled && sort === "popular",
    ),
    active: usePagedProblems(
      useCallback((page: number) => fetchPuzzleCatalog("active", page), []),
      enabled && sort === "active",
    ),
  };
  return { list: lists[sort], sort, setSort };
}

/**
 * The list itself, as on the web: the order chips (the web's select) and the
 * cards with a line between them, from edge to edge and in no panel, then
 * "Load more". A failure with nothing to show is one row that tries again.
 */
export function PuzzleCatalog({ list, sort, setSort }: PuzzleCatalogState) {
  // puzzle.list.sorts.{new,popular,active}
  const { t } = useTranslation();
  return (
    <View style={styles.root}>
      <FilterChips
        options={MOBILE_PUZZLE_SORTS.map((s) => ({
          value: s,
          label: t(`puzzle.list.sorts.${s}`),
        }))}
        selected={sort}
        onSelect={(value) => {
          const next = MOBILE_PUZZLE_SORTS.find((s) => s === value);
          if (next) setSort(next);
        }}
        accessibilityLabel={t("puzzle.list.sortLabel")}
        testID="puzzles-sort"
      />
      <View>
        <PuzzleRows list={list} />
      </View>
    </View>
  );
}

function PuzzleRows({ list }: { list: PagedProblems<CatalogPuzzle> }) {
  const { t } = useTranslation();
  const { state, reload, loadMore, updateRow } = list;
  const pressLike = useLikePress();
  const like = (puzzle: CatalogPuzzle) =>
    pressLike(
      puzzle,
      (want) => setContentLike({ kind: "puzzle", id: puzzle.id }, want),
      (liked, likeCount) => updateRow(puzzle.id, { liked, likeCount }),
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
          testID="puzzles-failed"
        />
      </Lined>
    );
  }
  return (
    <Lined>
      {state.problems.length === 0 && !state.hasMore ? (
        <ListRow title={t("puzzle.list.empty")} testID="puzzles-empty" />
      ) : (
        state.problems.map((puzzle) => (
          <PuzzleCatalogRow key={puzzle.id} puzzle={puzzle} onLike={like} />
        ))
      )}
      {state.hasMore ? (
        <LoadMoreRow
          key="more"
          more={state.more}
          onPress={() => void loadMore()}
          testID="puzzles-more"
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
