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
  Button,
  ListSection,
  Screen,
  SelectRow,
} from "../../../components";
import { featuredProblemSessionParams } from "../../../features/fen/lib/route-params";
import {
  DISPLAY_MODE_OPTIONS,
  parseDisplayMode,
} from "../../../features/position-memory/display-mode";
import { fetchMemoryPosition } from "../../../features/position-memory/memory-positions-api";
import {
  MEMORIZE_TIME_OPTIONS,
  usePositionMemorySettings,
} from "../../../features/position-memory/settings";
import { BoardAccordion } from "../../../features/puzzle/components/BoardAccordion";
import { PiecesInfo } from "../../../features/puzzle/components/PiecesInfo";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * A featured position-memory problem's page (the web's
 * `/practice/position-memory/[id]`), laid out as a puzzle's page is: the
 * author's description, the pieces as text (without the side to move, as
 * the web leaves it out here), the board behind "Show Board", then the
 * display mode (memorise from the board or from the piece list) and the
 * memorization time — the web's start form, both kept across problems —
 * and Start in the footer. The web's author, likes, other problems, forks
 * and comments are not ported: the app shows no other user's content.
 */
export default function MemoryPositionDetail() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { settings, updateSettings } = usePositionMemorySettings();
  const { state: position, loaded } = useFetchedRecord(id ?? "", () =>
    fetchMemoryPosition(id ?? ""),
  );

  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          title: loaded?.title ?? title ?? t("practice.positionMemory.title"),
        }}
      />
      {loaded === null ? (
        <View style={styles.center}>
          {position === null ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : (
            <Text style={{ color: colors.foreground }}>
              {t("positionMemory.list.loadFailed")}
            </Text>
          )}
        </View>
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.content}>
            {loaded.description ? (
              <ListSection
                title={t("positionMemory.detail.descriptionSection")}
              >
                <Text
                  style={[styles.description, { color: colors.foreground }]}
                >
                  {loaded.description}
                </Text>
              </ListSection>
            ) : null}
            <PiecesInfo fen={loaded.fen} showSideToMove={false} />
            <BoardAccordion
              fen={loaded.fen}
              flipped={isBlackToMoveFromFen(loaded.fen)}
              maxSize={width - BOARD_INSET}
              testID="memory-position-detail-board"
            />
            <ListSection>
              <SelectRow
                label={t("positionMemory.setup.displayMode")}
                options={DISPLAY_MODE_OPTIONS}
                value={parseDisplayMode(settings.displayMode)}
                onChange={(displayMode) => updateSettings({ displayMode })}
                formatOption={(mode) =>
                  mode === "text"
                    ? t("positionMemory.setup.displayModeText")
                    : t("positionMemory.setup.displayModeBoard")
                }
                optionTestID="display-mode-option"
                testID="display-mode"
              />
              <SelectRow
                label={t("positionMemory.setup.memorizeTime")}
                options={MEMORIZE_TIME_OPTIONS}
                value={
                  MEMORIZE_TIME_OPTIONS.find(
                    (s) => s === settings.memorizeSeconds,
                  ) ?? null
                }
                onChange={(memorizeSeconds) =>
                  updateSettings({ memorizeSeconds })
                }
                formatOption={(s) =>
                  t("positionMemory.setup.seconds", { count: s })
                }
                testID="memorize-time"
              />
            </ListSection>
          </ScrollView>
          <BottomBar>
            <Button
              title={t("positionMemory.detail.start")}
              icon="play"
              size="lg"
              fullWidth
              testID="memory-position-start"
              onPress={() =>
                router.push({
                  pathname: "/practice/position-memory/session",
                  params: featuredProblemSessionParams({
                    id: loaded.id,
                    fen: loaded.fen,
                    seconds: settings.memorizeSeconds,
                    display: parseDisplayMode(settings.displayMode),
                  }),
                })
              }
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
