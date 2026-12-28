import { useCallback, useLayoutEffect } from "react";
import { RefreshControl, ScrollView, StyleSheet } from "react-native";
import { useNavigation, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { mayHaveUsername } from "../../../auth/membership";
import { useAuth } from "../../../auth/use-auth";
import {
  AboveFloatingActionButton,
  BOARD_THUMB_SIZE,
  BoardThumb,
  ListRow,
  ListSection,
  Screen,
  SkeletonListSection,
  useFloatingActionButtonClearance,
} from "../../../components";
import { HelpHeaderButton } from "../../../features/help/ScreenHelp";
import { ModerationSnackbar } from "../../../features/moderation";
import {
  DailyPuzzleContent,
  DailyPuzzleSkeleton,
} from "../../../features/puzzle/DailyPuzzleCard";
import {
  ProblemCatalog,
  useProblemCatalog,
} from "../../../features/problem-list/ProblemCatalog";
import { type PuzzleSummary } from "../../../features/puzzle/puzzles-api";
import { usePuzzleHelp } from "../../../features/puzzle/use-puzzle-help";
import { usePuzzleList } from "../../../features/puzzle/use-puzzle-list";
import { CreateProblemButton } from "../../../features/position-compose/CreateProblemButton";
import { SharedGamesSignUpOffer } from "../../../features/shared-games/SharedGamesList";
import { spacing } from "../../../theme";
import { usePullToRefresh } from "../../../lib/use-pull-to-refresh";
import { ScreenNoticeSnackbar } from "../../../navigation/ScreenNoticeSnackbar";

/** Placeholder rows for the featured set while it loads. */
const FEATURED_SKELETON_ROWS = 4;

/**
 * Puzzles (the web's `/practice/puzzle`): the Daily Puzzle, drawn as a
 * card (`DailyPuzzleContent`), and under it every puzzle members submitted,
 * newest first, with the web's orders and cards (`ProblemCatalog`).
 *
 * @description
 * A puzzle's title and description are text another member wrote, so the
 * list is for a signed-in member with a username, who can report and block.
 * The server sends another member's puzzle only once the text check has
 * passed its current text, by an author the app can name, never across a
 * block and never one the viewer reported. The viewer's own is there at
 * once, marked "In review" until then, so that it does not look gone right
 * after it is published. Anyone else gets the featured set the operators
 * picked, each row led by its position, and the offer of an account that
 * opens the rest.
 *
 * Report and Block are on a puzzle's page, not on a row. The page closes as
 * either happens and leaves its notice to this screen, which reads the list
 * again without what was hidden.
 *
 * Over them floats the "+" that writes a puzzle or goes on with a draft
 * (`CreateProblemButton`), drawn whatever became of the read and for a
 * signed-out player too. The viewer's published puzzles have a list of their
 * own in My Page's "Published" section. The composer is left back to
 * here, so the screen shows its notice, above the button.
 *
 * The Daily Puzzle and the featured set are a cached read
 * (`usePuzzleList`): the last good answer is drawn at once and refreshed on
 * focus. Before any answer is known, the card and the rows are drawn as
 * placeholders of their own shape. When that read fails for a member, only
 * the card is missing: the list says itself whether it could be read.
 */
export default function PuzzleList() {
  const { t } = useTranslation();
  const router = useRouter();
  const auth = useAuth();
  // Until it is known who is signed in, the list's placeholder is drawn.
  const closed = auth.status !== "loading" && !mayHaveUsername(auth);
  const { state, reload } = usePuzzleList();
  const catalog = useProblemCatalog("puzzle", mayHaveUsername(auth));
  const reloadCatalog = catalog.list.reload;
  const pullToRefresh = usePullToRefresh(
    useCallback(async () => {
      await Promise.all([reload(), ...(closed ? [] : [reloadCatalog()])]);
    }, [reload, closed, reloadCatalog]),
  );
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
    <Screen edges={[]}>
      <ScrollView
        contentContainerStyle={[
          styles.content,
          { paddingBottom: buttonClearance + spacing.md },
        ]}
        refreshControl={<RefreshControl {...pullToRefresh} />}
      >
        {state.status === "loading" ? (
          <DailyPuzzleSkeleton />
        ) : daily ? (
          <DailyPuzzleContent puzzle={daily} testID="puzzle-daily" />
        ) : null}
        {!closed ? (
          <ProblemCatalog {...catalog} />
        ) : (
          <>
            {state.status === "loading" ? (
              <SkeletonListSection
                title={t("puzzle.featured")}
                rows={FEATURED_SKELETON_ROWS}
                subtitle
                leadingSize={BOARD_THUMB_SIZE}
              />
            ) : state.status === "failed" ? (
              <ListSection>
                <ListRow title={t("puzzle.loadFailed")} />
              </ListSection>
            ) : (
              <ListSection title={t("puzzle.featured")}>
                {featured.length > 0 ? (
                  featured.map((p) => row(p))
                ) : (
                  <ListRow title={t("puzzle.list.empty")} />
                )}
              </ListSection>
            )}
            <SharedGamesSignUpOffer
              messages={{
                signUp: t("puzzle.list.signUpMessage"),
                username: t("puzzle.list.usernameMessage"),
              }}
            />
          </>
        )}
      </ScrollView>
      <CreateProblemButton kind="puzzle" />
      <AboveFloatingActionButton>
        <ScreenNoticeSnackbar />
        <ModerationSnackbar />
      </AboveFloatingActionButton>
      {help.sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
});
