import { useLayoutEffect } from "react";
import { RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import {
  BOARD_THUMB_SIZE,
  BoardThumb,
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
  useFloatingActionButtonClearance,
} from "../../../components";
import { HelpHeaderButton } from "../../../features/help/ScreenHelp";
import {
  DailyPuzzleContent,
  DailyPuzzleSkeleton,
} from "../../../features/puzzle/DailyPuzzleCard";
import { type PuzzleSummary } from "../../../features/puzzle/puzzles-api";
import { usePuzzleHelp } from "../../../features/puzzle/use-puzzle-help";
import { usePuzzleList } from "../../../features/puzzle/use-puzzle-list";
import { CreatePuzzleButton } from "../../../features/puzzle-compose/CreatePuzzleButton";
import { spacing } from "../../../theme";
import { usePullToRefresh } from "../../../lib/use-pull-to-refresh";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";

/** Placeholder rows for the featured set while it loads. */
const FEATURED_SKELETON_ROWS = 4;

/**
 * Puzzles (the web's `/practice/puzzle`): the Daily Puzzle, drawn as a
 * card (`DailyPuzzleContent`), and the featured set the
 * operators picked, each row led by its position as the web's list cards
 * are. The app does not list the user-submitted pool, so it shows no
 * unmoderated user content.
 *
 * Over them floats the "+" that writes a puzzle or goes on with a draft
 * (`CreatePuzzleButton`), drawn whatever became of the read and for a
 * signed-out player too. The viewer's published puzzles are not reached from
 * here: they are the viewer's own things rather than puzzles to solve, and
 * My Page's "Published" section leads to them. The composer is left back to
 * here, so the screen shows its notice, above the button.
 *
 * The list is a cached read (`usePuzzleList`): the
 * last good answer is drawn at once and refreshed on focus. Before any
 * answer is known, the card and the rows are drawn as placeholders of their
 * own shape, so the list does not jump from one line to a full screen.
 */
export default function PuzzleList() {
  const { t } = useTranslation();
  const router = useRouter();
  const { state, reload } = usePuzzleList();
  const pullToRefresh = usePullToRefresh(reload);
  const navigation = useNavigation();
  const help = usePuzzleHelp();
  const openHelp = help.open;
  const buttonClearance = useFloatingActionButtonClearance();

  useLayoutEffect(() => {
    navigation.setOptions({
      headerRight: () => <HelpHeaderButton onPress={openHelp} />,
    });
  }, [navigation, openHelp]);

  const open = (puzzle: PuzzleSummary) =>
    router.push({
      pathname: "/practice/puzzle/[id]",
      params: { id: puzzle.id, title: puzzle.title },
    });

  const row = (puzzle: PuzzleSummary) => (
    <ListRow
      key={puzzle.id}
      testID={`puzzle-${puzzle.id}`}
      leading={<BoardThumb fen={puzzle.fen} />}
      title={puzzle.title}
      subtitle={
        isBlackToMoveFromFen(puzzle.fen)
          ? t("puzzle.blackToMove")
          : t("puzzle.whiteToMove")
      }
      onPress={() => open(puzzle)}
    />
  );

  const daily = state.status === "ready" ? state.value.daily : null;
  const featured =
    state.status === "ready"
      ? state.value.featured.filter((p) => p.id !== daily?.id)
      : [];

  return (
    <Screen edges={[]} wide>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: buttonClearance + spacing.md },
        ]}
        refreshControl={<RefreshControl {...pullToRefresh} />}
      >
        {state.status === "loading" ? (
          <>
            <DailyPuzzleSkeleton />
            <SkeletonListSection
              title={t("puzzle.featured")}
              footer={t("puzzle.moreOnWeb")}
              rows={FEATURED_SKELETON_ROWS}
              subtitle
              collection
              leadingSize={BOARD_THUMB_SIZE}
            />
          </>
        ) : state.status === "failed" ? (
          <ListSection>
            <ListRow title={t("puzzle.loadFailed")} />
          </ListSection>
        ) : (
          <>
            {daily && (
              <DailyPuzzleContent
                puzzle={daily}
                testID={`puzzle-${daily.id}`}
              />
            )}
            <ListSection
              title={t("puzzle.featured")}
              footer={t("puzzle.moreOnWeb")}
              collection
            >
              {featured.length > 0 ? (
                featured.map((p) => row(p))
              ) : (
                <ListRow title={t("puzzle.list.empty")} />
              )}
            </ListSection>
          </>
        )}
      </ScrollView>
      <CreatePuzzleButton />
      <View
        pointerEvents="box-none"
        style={[styles.notice, { bottom: buttonClearance }]}
      >
        <ScreenNoticeSnackbar />
      </View>
      {help.sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
  notice: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
  },
});
