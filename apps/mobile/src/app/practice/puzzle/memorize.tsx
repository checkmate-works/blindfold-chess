import { ScrollView, StyleSheet } from "react-native";
import { Stack, useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { BottomBar, Button, Screen } from "../../../components";
import { puzzlePositionSessionParams } from "../../../features/fen/lib/route-params";
import { parseDisplayMode } from "@blindfold-chess/features/position-memory";
import { MemorizeSettingsSection } from "../../../features/position-memory/MemorizeSettingsSection";
import { usePositionMemorySettings } from "../../../features/position-memory/settings";
import { BoardAccordion } from "../../../features/puzzle/components/BoardAccordion";
import { PiecesInfo } from "../../../features/puzzle/components/PiecesInfo";
import { useContentWidth } from "../../../layout";
import { spacing } from "../../../theme";

/**
 * The start of a position-memory run on a puzzle's position, pushed from the
 * puzzle's page ("Memorize only"). It is laid out as a featured problem's
 * page: the pieces as text (without the side to move, which recreating the
 * position does not ask), the board behind "Show Board", the display mode
 * and the memorization time, and Start in the footer. The two settings are
 * the ones every position-memory run reads, so a choice made here is kept
 * for the next run wherever it starts. The puzzle's page hands over the
 * position itself (`fen`), so nothing is fetched again.
 *
 * Start opens the session with `from=puzzle` and no `id`, so nothing is
 * recorded; its result's "Back to Puzzle" pops this screen too and lands on
 * the puzzle's page, while "Try Again" replays on the same settings.
 */
export default function PuzzleMemorizeSetup() {
  const { t } = useTranslation();
  const router = useRouter();
  const width = useContentWidth();
  const { fen } = useLocalSearchParams<{ fen: string }>();
  const { settings, updateSettings } = usePositionMemorySettings();
  const position = fen ?? "";

  return (
    <Screen edges={[]}>
      <Stack.Screen options={{ title: t("practice.positionMemory.title") }} />
      <ScrollView contentContainerStyle={styles.content}>
        <PiecesInfo fen={position} showSideToMove={false} />
        <BoardAccordion
          fen={position}
          flipped={isBlackToMoveFromFen(position)}
          maxSize={width - BOARD_INSET}
          testID="puzzle-memorize-board"
        />
        <MemorizeSettingsSection
          settings={settings}
          updateSettings={updateSettings}
        />
      </ScrollView>
      <BottomBar>
        <Button
          title={t("positionMemory.detail.start")}
          icon="play"
          size="lg"
          fullWidth
          testID="puzzle-memorize-start"
          disabled={!position}
          onPress={() =>
            router.push({
              pathname: "/practice/position-memory/session",
              params: puzzlePositionSessionParams({
                fens: [position],
                seconds: String(settings.memorizeSeconds),
                display: parseDisplayMode(settings.displayMode),
              }),
            })
          }
        />
      </BottomBar>
    </Screen>
  );
}

/** The page's padding on both sides and the accordion's border. */
const BOARD_INSET = spacing.md * 2 + 2;

const styles = StyleSheet.create({
  content: {
    padding: spacing.md,
    gap: spacing.lg,
  },
});
