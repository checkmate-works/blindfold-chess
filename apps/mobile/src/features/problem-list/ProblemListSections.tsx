import type { ReactNode } from "react";
import { ActivityIndicator } from "react-native";
import { useTranslation } from "react-i18next";

import {
  BOARD_THUMB_SIZE,
  ListRow,
  ListSection,
  SkeletonListSection,
} from "../../components";
import { useTheme } from "../../theme";
import type { PagedProblems } from "./use-paged-problems";

/** Placeholder rows while the first page loads. */
const SKELETON_ROWS = 4;

/** The placeholder of a list whose rows are led by a `BoardThumb`. */
export function ProblemListSkeleton({
  subtitle,
  footnote,
  footer,
}: {
  subtitle?: boolean;
  footnote?: boolean;
  footer?: string;
}) {
  return (
    <SkeletonListSection
      rows={SKELETON_ROWS}
      subtitle={subtitle}
      footnote={footnote}
      collection
      leadingSize={BOARD_THUMB_SIZE}
      footer={footer}
    />
  );
}

/**
 * The panels of a list of the viewer's problems (`usePagedProblems`): rows
 * of skeleton until the first answer, then the problems and "Load more"
 * while there are more, or a line to try again when nothing could be read.
 *
 * "Load more" is a panel of its own: in a regular window the problems fill
 * two columns, where it would read as one of them.
 */
export function ProblemListSections<T extends { readonly id: string }>({
  list,
  renderRow,
  empty,
  subtitle,
  footnote,
  footer,
  testID,
}: {
  list: PagedProblems<T>;
  /** One problem's row, a `ListRow` led by a `BoardThumb`. */
  renderRow: (problem: T) => ReactNode;
  /** What a list with nothing in it shows. */
  empty: ReactNode;
  /** The rows have a subtitle / a footnote: for the placeholder's shape. */
  subtitle?: boolean;
  footnote?: boolean;
  /** Under the last panel. */
  footer?: string;
  /** `<testID>-failed` and `<testID>-more`. */
  testID: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { state, reload, loadMore } = list;

  if (state.status === "loading") {
    return (
      <ProblemListSkeleton
        subtitle={subtitle}
        footnote={footnote}
        footer={footer}
      />
    );
  }
  if (state.status === "failed") {
    return (
      <ListSection>
        <ListRow
          title={t("problemList.loadFailed")}
          subtitle={t("problemList.tapToRetry")}
          accessory="none"
          onPress={() => void reload()}
          testID={`${testID}-failed`}
        />
      </ListSection>
    );
  }
  if (state.problems.length === 0 && !state.hasMore) return empty;
  return (
    <>
      <ListSection footer={state.hasMore ? undefined : footer} collection>
        {state.problems.map(renderRow)}
      </ListSection>
      {state.hasMore ? (
        <ListSection footer={footer}>
          <ListRow
            title={
              state.more === "failed"
                ? t("problemList.loadMoreFailed")
                : t("problemList.loadMore")
            }
            accessory="none"
            trailing={
              state.more === "loading" ? (
                <ActivityIndicator color={colors.mutedForeground} />
              ) : undefined
            }
            disabled={state.more === "loading"}
            onPress={() => void loadMore()}
            testID={`${testID}-more`}
          />
        </ListSection>
      ) : null}
    </>
  );
}
