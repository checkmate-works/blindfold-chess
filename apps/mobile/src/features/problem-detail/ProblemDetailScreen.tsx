import type { ReactNode } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { Stack } from "expo-router";
import type { MobileMemoryPosition } from "@blindfold-chess/features/mobile-api";

import { BottomBar, Screen, SectionTitle } from "../../components";
import type { useFetchedRecord } from "../../lib/use-fetched-record";
import { fontSize, spacing, useTheme } from "../../theme";
import type { useHelpSheet } from "../help/ScreenHelp";
import { OwnProblemWebSection } from "../own-problems/OwnProblemWebSection";
import type { OwnProblemKind } from "../own-problems/own-problems-api";
import { useProblemByline } from "../problem-author/use-problem-byline";
import { useDetailBoard } from "../puzzle/components/DetailBoard";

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
 * `ListSection` panel holds rows, not prose), the way to the viewer's own
 * problem on the web, and the actions in the footer.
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
  const { colors } = useTheme();
  const byline = useProblemByline(
    loaded ? { kind, id: loaded.id } : null,
    loaded?.likeCount,
  );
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
      {loaded === null ? (
        <View style={styles.center}>
          {state === null ? (
            <ActivityIndicator size="large" color={colors.primary} />
          ) : (
            <Text style={{ color: colors.foreground }}>{loadFailedText}</Text>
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
              <OwnProblemWebSection kind={kind} id={loaded.id} />
            ) : null}
          </ScrollView>
          <BottomBar>{footer}</BottomBar>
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
