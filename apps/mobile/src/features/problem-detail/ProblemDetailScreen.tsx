import { useMemo, useRef, type ReactNode } from "react";
import { ScrollView, StyleSheet, Text, View } from "react-native";
import { Stack, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import type { MobileMemoryPosition } from "@blindfold-chess/features/mobile-api";

import { BottomBar, Screen, SectionTitle } from "../../components";
import { ScreenMessage } from "../../components/ScreenMessage";
import type { useFetchedRecord } from "../../lib/use-fetched-record";
import { useScrollIntoView } from "../../lib/use-scroll-into-view";
import { ScreenNoticeSnackbar } from "../../navigation/ScreenNoticeSnackbar";
import { fontSize, spacing, useTheme } from "../../theme";
import type { useHelpSheet } from "../help/ScreenHelp";
import { OwnProblemSection } from "../own-problems/OwnProblemSection";
import {
  OWN_PROBLEM_ROUTES,
  type OwnProblemKind,
} from "../own-problems/own-problems-api";
import { useProblemByline } from "../problem-author/use-problem-byline";
import { useDetailBoard } from "../puzzle/components/DetailBoard";
import {
  TopicCommentOverlays,
  useTopicCommentsController,
} from "../topic-comments/TopicCommentOverlays";
import { TopicComments } from "../topic-comments/TopicComments";
import { problemCommentTopic } from "./problem-comment-topic";

/** What the page reads of a problem: a position-memory problem's fields. */
type Problem = MobileMemoryPosition;

type Props = {
  kind: OwnProblemKind;
  /** The problem, as `useFetchedRecord` loads it. */
  record: ReturnType<typeof useFetchedRecord<Problem>>;
  /** The header's title until the problem has loaded. */
  title: string;
  /** Said in place of the page when the problem cannot be read. */
  loadFailedText: string;
  descriptionTitle: string;
  help: ReturnType<typeof useHelpSheet>;
  /** Whether the board's cover names the side to move. */
  showSideToMove: boolean;
  /** Prefixes the ids of the board and its flip button. */
  boardTestID: string;
  /** Under the description: what the player sets before starting. */
  children?: ReactNode;
  /** The bottom bar's actions, drawn once the problem has loaded. */
  footer: ReactNode;
};

/**
 * A problem's page, a puzzle's or a position-memory problem's: the board at
 * the top under its cover, the line with the author and the heart, the
 * author's description (running text under its heading, on no panel: a
 * `ListSection` panel holds rows, not prose), what the viewer can do with a
 * problem of their own (edit it, open it on the web, delete it), the
 * comments, and the actions in the footer.
 *
 * The comments are other members' text, shown to signed-in members only and
 * once checked, each with its own Report and Block (`TopicComments`). They
 * come last, as on the web, so that the settings and the start are not below
 * a thread. The snackbar a block answers with lies over the scrolling part,
 * above the footer.
 *
 * The author line's "⋯" opens the same sheet as a comment's. A report of the
 * problem or a block of its author closes the page, back to where it was
 * opened, which reads itself again: from then on the server no longer offers
 * the problem to this viewer (a featured one keeps its page, without the
 * author). The block's notice, with Undo, is left to the screen underneath.
 * The viewer deleting their own problem closes it the same way, and the
 * notice that it was deleted is left to that screen too.
 *
 * The notice of the action that led here (a problem just published, or its
 * changes saved) shows on this page. It is drawn before the problem has
 * loaded too: a notice nobody takes within three seconds is dropped, and a
 * slow read would lose it.
 */
export function ProblemDetailScreen({
  kind,
  record: { state, loaded },
  title,
  loadFailedText,
  descriptionTitle,
  help,
  showSideToMove,
  boardTestID,
  children,
  footer,
}: Props) {
  const { i18n } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const comments = useTopicCommentsController();
  const { scrollRef, onScrollViewLayout, scrollIntoView } = useScrollIntoView();
  const id = loaded?.id;
  const commentTopic = useMemo(
    () =>
      id === undefined ? null : problemCommentTopic(kind, id, i18n.language),
    [kind, id, i18n.language],
  );
  const byline = useProblemByline(
    loaded ? { kind, id: loaded.id } : null,
    loaded?.likeCount,
    comments.list.onActions,
  );
  const reported = useRef(false);
  const left = useRef(false);

  // Only once, as a report's "Block this member too" does both.
  const leave = () => {
    if (left.current) return;
    left.current = true;
    if (router.canGoBack()) router.back();
    else router.replace(OWN_PROBLEM_ROUTES[kind].practice);
  };
  const overlays = {
    ...comments,
    closeActions: () => {
      comments.closeActions();
      if (reported.current) leave();
    },
    onBlocked: (userId: string) => {
      if (userId === byline.authorId) leave();
      else comments.onBlocked(userId);
    },
    onReported: (targetId: string) => {
      if (targetId === id) reported.current = true;
      else comments.onReported(targetId);
    },
  };
  const detailBoard = useDetailBoard({
    fen: loaded?.fen,
    showSideToMove,
    onHelp: help.open,
    testID: boardTestID,
  });

  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          headerRight: detailBoard.headerRight,
          title: loaded?.title ?? title,
        }}
      />
      <View style={styles.scrolling}>
        {loaded === null ? (
          <ScreenMessage message={state === null ? null : loadFailedText} />
        ) : (
          <>
            <ScrollView
              ref={scrollRef}
              contentContainerStyle={styles.content}
              onLayout={onScrollViewLayout}
            >
              {detailBoard.board}
              {byline.row}
              {loaded.description ? (
                <View>
                  <SectionTitle style={styles.descriptionTitle}>
                    {descriptionTitle}
                  </SectionTitle>
                  <Text
                    style={[styles.description, { color: colors.foreground }]}
                  >
                    {loaded.description}
                  </Text>
                </View>
              ) : null}
              {children}
              {byline.isOwn ? (
                <OwnProblemSection
                  kind={kind}
                  id={loaded.id}
                  onDeleted={leave}
                />
              ) : null}
              {commentTopic ? (
                <TopicComments
                  topic={commentTopic}
                  {...comments.list}
                  scrollIntoView={scrollIntoView}
                />
              ) : null}
            </ScrollView>
            <TopicCommentOverlays
              topic={commentTopic}
              controller={overlays}
              leaving={left}
            />
          </>
        )}
        <ScreenNoticeSnackbar leaving={left} />
      </View>
      {loaded !== null && <BottomBar>{footer}</BottomBar>}
      {help.sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  scrolling: {
    flex: 1,
  },
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  descriptionTitle: {
    marginBottom: 12,
  },
  description: {
    fontSize: fontSize.md,
    lineHeight: 22,
  },
});
