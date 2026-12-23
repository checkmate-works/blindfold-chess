import { useFetchedRecord } from "../../../lib/use-fetched-record";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import {
  BottomBar,
  ModeButtonRow,
  Screen,
  SectionTitle,
} from "../../../components";
import { usePuzzleHelp } from "../../../features/puzzle/use-puzzle-help";
import { useDetailBoard } from "../../../features/puzzle/components/DetailBoard";
import { fetchPuzzle } from "../../../features/puzzle/puzzles-api";
import { OwnProblemWebSection } from "../../../features/own-problems/OwnProblemWebSection";
import { useProblemByline } from "../../../features/problem-author/use-problem-byline";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * A puzzle's page (the web's `/practice/puzzle/[id]`): the board at the top
 * under its cover of the side to move and the pieces as text, opened by
 * "Show Board" on it (not counted as a peek here, as on the web; see
 * `useDetailBoard`), "About This Puzzle" with the author's description
 * under it (running text under its heading, on no panel: a `ListSection`
 * panel holds rows, not prose), and the footer's two actions side by side: "Start solving" (primary) and
 * "Memorize only", the web's "Just memorize this position" under a label
 * short enough to stay on one line beside it. It pushes
 * `practice/puzzle/memorize`, where the display mode and the memorization
 * time are set before a position-memory run on the puzzle's position
 * (`from=puzzle`), so the position is recreated without being solved. The
 * web's new game from here is not ported (a game in the app starts from the
 * standard position), and its other puzzles and comments are not either:
 * neither is checked when it is written, and the app shows of another
 * member only what is.
 *
 * Under the board is the line with the puzzle's author and the heart
 * (`useProblemByline`, which says who is shown an author; Report and Block
 * are on the profile the author's name opens), so a puzzle can be liked
 * before it is solved, as on the web, and not only from the result screen.
 *
 * The viewer's own problem opens here too, featured or not (from their list,
 * `./mine`), and ends with the way to it on the web, where it is edited.
 */
export default function PuzzleDetail() {
  const { t } = useTranslation();
  const help = usePuzzleHelp();
  const router = useRouter();
  const { colors } = useTheme();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { state: puzzle, loaded } = useFetchedRecord(id ?? "", () =>
    fetchPuzzle(id ?? ""),
  );
  const byline = useProblemByline(
    loaded ? { kind: "puzzle", id: loaded.id } : null,
    loaded?.likeCount,
  );
  const detailBoard = useDetailBoard({
    fen: loaded?.fen,
    showSideToMove: true,
    onHelp: help.open,
    testID: "puzzle-detail-board",
  });

  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          headerRight: detailBoard.headerRight,
          title: loaded?.title ?? title ?? t("puzzle.title"),
        }}
      />
      {loaded === null ? (
        <View style={styles.center}>
          {puzzle === null ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : (
            <Text style={{ color: colors.foreground }}>
              {t("puzzle.loadFailed")}
            </Text>
          )}
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            {detailBoard.board}
            {byline.row}
            {loaded.description ? (
              <View>
                <SectionTitle style={styles.descriptionTitle}>
                  {t("puzzle.detail.descriptionSection")}
                </SectionTitle>
                <Text
                  style={[styles.description, { color: colors.foreground }]}
                >
                  {loaded.description}
                </Text>
              </View>
            ) : null}
            {byline.isOwn ? (
              <OwnProblemWebSection kind="puzzle" id={loaded.id} />
            ) : null}
          </ScrollView>
          <BottomBar>
            <ModeButtonRow
              secondary={{
                title: t("puzzle.detail.memorize"),
                icon: "eye-off-outline",
                testID: "puzzle-memorize-only",
                onPress: () =>
                  router.push({
                    pathname: "/practice/puzzle/memorize",
                    params: { fen: loaded.fen },
                  }),
              }}
              primary={{
                title: t("puzzle.detail.startSolving"),
                icon: "play",
                testID: "puzzle-start",
                onPress: () =>
                  router.push({
                    pathname: "/practice/puzzle/session",
                    params: { id: loaded.id },
                  }),
              }}
            />
          </BottomBar>
        </>
      )}
      {help.sheet}
    </Screen>
  );
}

const styles = StyleSheet.create({
  center: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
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
