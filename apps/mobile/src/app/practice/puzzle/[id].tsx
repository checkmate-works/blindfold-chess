import { useFetchedRecord } from "../../../lib/use-fetched-record";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import {
  BottomBar,
  ListSection,
  ModeButtonRow,
  Screen,
} from "../../../components";
import { puzzlePositionSessionParams } from "../../../features/fen/lib/route-params";
import { parseDisplayMode } from "../../../features/position-memory/display-mode";
import { usePositionMemorySettings } from "../../../features/position-memory/settings";
import { BoardAccordion } from "../../../features/puzzle/components/BoardAccordion";
import { PiecesInfo } from "../../../features/puzzle/components/PiecesInfo";
import { fetchPuzzle } from "../../../features/puzzle/puzzles-api";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * A puzzle's page (the web's `/practice/puzzle/[id]`): "About This Puzzle"
 * with the author's description, the pieces as text, the board behind a
 * "Show Board" accordion (not counted as a peek here, as on the web), and
 * the footer's two actions side by side: "Start solving" (primary) and the
 * web's "Just memorize this position", which opens a position-memory run
 * on the puzzle's position (`from=puzzle`) on the clock last set for
 * position memory, so the position is recreated without being solved. The
 * web's new game from here is not ported (a game in the app starts from the
 * standard position), and its author, likes, other puzzles and comments are
 * not either: the app shows no other user's content.
 */
export default function PuzzleDetail() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { settings: memorySettings } = usePositionMemorySettings();
  const { state: puzzle, loaded } = useFetchedRecord(id ?? "", () =>
    fetchPuzzle(id ?? ""),
  );

  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{ title: loaded?.title ?? title ?? t("puzzle.title") }}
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
            {loaded.description ? (
              <ListSection title={t("puzzle.detail.descriptionSection")}>
                <Text
                  style={[styles.description, { color: colors.foreground }]}
                >
                  {loaded.description}
                </Text>
              </ListSection>
            ) : null}
            <PiecesInfo fen={loaded.fen} />
            <BoardAccordion
              fen={loaded.fen}
              flipped={isBlackToMoveFromFen(loaded.fen)}
              maxSize={width - BOARD_INSET}
              testID="puzzle-detail-board"
            />
          </ScrollView>
          <BottomBar>
            <ModeButtonRow
              secondary={{
                title: t("puzzle.detail.memorizeOnly"),
                icon: "eye-off-outline",
                testID: "puzzle-memorize-only",
                onPress: () =>
                  router.push({
                    pathname: "/practice/position-memory/session",
                    params: puzzlePositionSessionParams({
                      fens: [loaded.fen],
                      seconds: String(memorySettings.memorizeSeconds),
                      display: parseDisplayMode(memorySettings.displayMode),
                    }),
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
    </Screen>
  );
}

/** The page's padding on both sides and the accordion's border. */
const BOARD_INSET = spacing.md * 2 + 2;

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
  description: {
    fontSize: fontSize.md,
    lineHeight: 22,
    padding: spacing.md,
  },
});
