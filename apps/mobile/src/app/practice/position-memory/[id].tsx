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

import { BottomBar, Button, Screen, SectionTitle } from "../../../components";
import { featuredProblemSessionParams } from "../../../features/fen/lib/route-params";
import { parseDisplayMode } from "@blindfold-chess/features/position-memory";
import { MemorizeSettingsSection } from "../../../features/position-memory/MemorizeSettingsSection";
import { fetchMemoryPosition } from "../../../features/position-memory/memory-positions-api";
import { usePositionMemorySettings } from "../../../features/position-memory/settings";
import { usePositionMemoryHelp } from "../../../features/position-memory/use-position-memory-help";
import { useDetailBoard } from "../../../features/puzzle/components/DetailBoard";
import { OwnProblemWebSection } from "../../../features/own-problems/OwnProblemWebSection";
import { useProblemByline } from "../../../features/problem-author/use-problem-byline";
import { fontSize, spacing, useTheme } from "../../../theme";

/**
 * A featured position-memory problem's page (the web's
 * `/practice/position-memory/[id]`), laid out as a puzzle's page is: the
 * board at the top under its cover of the pieces as text (without the side
 * to move, as the web leaves it out here), opened by "Show Board" on it,
 * the author's description under it (running text under its heading, on
 * no panel: a `ListSection` panel holds rows, not prose), then the display mode (memorise from the board or from the piece list) and the
 * memorization time — the web's start form, both kept across problems —
 * and Start in the footer. Under the board is the line with the problem's
 * author and the heart (`useProblemByline`, which says who is shown an
 * author; Report and Block are on the profile the author's name opens). The
 * web's other problems, forks and comments are not ported: none is checked
 * when it is written, and the app shows of another member only what is.
 *
 * The viewer's own problem opens here too, featured or not (from their list,
 * `./mine`), and ends with the way to it on the web, where it is edited.
 */
export default function MemoryPositionDetail() {
  const { t } = useTranslation();
  const help = usePositionMemoryHelp();
  const router = useRouter();
  const { colors } = useTheme();
  const { id, title } = useLocalSearchParams<{ id: string; title?: string }>();
  const { settings, updateSettings } = usePositionMemorySettings();
  const { state: position, loaded } = useFetchedRecord(id ?? "", () =>
    fetchMemoryPosition(id ?? ""),
  );
  const byline = useProblemByline(
    loaded ? { kind: "memoryPosition", id: loaded.id } : null,
    loaded?.likeCount,
  );
  const detailBoard = useDetailBoard({
    fen: loaded?.fen,
    showSideToMove: false,
    onHelp: help.open,
    testID: "memory-position-detail-board",
  });

  return (
    <Screen edges={[]}>
      <Stack.Screen
        options={{
          headerRight: detailBoard.headerRight,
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
            {detailBoard.board}
            {byline.row}
            {loaded.description ? (
              <View>
                <SectionTitle style={styles.descriptionTitle}>
                  {t("positionMemory.detail.descriptionSection")}
                </SectionTitle>
                <Text
                  style={[styles.description, { color: colors.foreground }]}
                >
                  {loaded.description}
                </Text>
              </View>
            ) : null}
            <MemorizeSettingsSection
              settings={settings}
              updateSettings={updateSettings}
            />
            {byline.isOwn ? (
              <OwnProblemWebSection kind="memoryPosition" id={loaded.id} />
            ) : null}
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
