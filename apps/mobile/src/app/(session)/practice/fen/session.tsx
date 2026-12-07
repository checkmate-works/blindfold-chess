import { useCallback, useEffect, useRef, useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  EMPTY_BOARD_FEN,
  selectInitialPositions,
  summarizeFenSession,
} from "@blindfold-chess/features/fen-practice";
import {
  useFenPracticeSession,
  usePieceAccuracy,
} from "@blindfold-chess/features/fen-practice/client";

import { BottomBar, ModeButtonRow, Screen } from "../../../../components";
import {
  BoardTools,
  FenBoardEditor,
  FenDisplay,
  useFlipHeaderButton,
} from "../../../../features/fen/components";
import {
  isBoardEmpty,
  useProblemOrientation,
} from "../../../../features/fen/lib/board";
import {
  parseFenSessionParams,
  serializeFenResultParams,
  type FenSessionParams,
} from "../../../../features/fen/lib/route-params";
import { useTheme, spacing, fontSize } from "../../../../theme";

/**
 * The FEN drill's run, stacked top-down as the web's `FenRecreate`: the FEN
 * to read, the board tools and the editable board, then Skip and Submit
 * side by side in the footer, pinned as the other sessions' actions are so
 * Submit stays in reach while the board scrolls. The FEN stays pinned under the header while the rest
 * scrolls: the board with a palette above and below it is taller than a
 * phone's screen, and the player reads the FEN for every piece they place,
 * including the ones from the lower palette, which is only in reach once the
 * FEN has scrolled away. A hairline under it appears once content runs
 * beneath it. A run is one problem, as position memory's and a puzzle's
 * are, so there is no progress bar and Submit or Skip goes straight to the
 * result. The stack header carries the module's name and the ×, which
 * leaves the run.
 *
 * The web's skip and quit links under Submit are not ported as links: a
 * grey underlined line reads as a web page. Skip is an answer, so it is the
 * outlined half of the answer row; quit is the way out, so it is the ×.
 */
export default function FenSession() {
  const { t } = useTranslation();
  const router = useRouter();
  const { colors } = useTheme();
  const params = useLocalSearchParams<FenSessionParams>();

  // `usePieceAccuracy` resolves `pieceNames.<piece>` / `scoreDescriptions.<kind>`
  // relative to the namespace it is handed; on mobile that is `fen`, and the
  // web's `{piece}` placeholders are `{{piece}}` in the i18next resources.
  const translateFen = useCallback(
    (key: string, values?: Record<string, string>) => t(`fen.${key}`, values),
    [t],
  );
  const { pieceNames, accuracyDescriptions } = usePieceAccuracy(translateFen);

  // Read once. A link without a readable FEN falls back to the first
  // built-in problem.
  const [initialPositions] = useState(() => {
    const fens = parseFenSessionParams(params).fens.slice(0, 1);
    return selectInitialPositions(
      undefined,
      fens.length > 0 ? fens : undefined,
      1,
      false,
    );
  });

  const session = useFenPracticeSession({
    positions: initialPositions,
    pieceNames,
    accuracyDescriptions,
  });
  const {
    positions,
    phase,
    currentProblemIndex,
    originalPosition,
    recreatedPosition,
  } = session;

  // Whether content has scrolled under the pinned FEN, which then gets a
  // hairline so the edge where the board disappears reads as one.
  const [scrolled, setScrolled] = useState(false);
  const onScroll = useCallback(
    (event: NativeSyntheticEvent<NativeScrollEvent>) =>
      setScrolled(event.nativeEvent.contentOffset.y > 0),
    [],
  );

  const [flipped, toggleFlipped] = useProblemOrientation(
    currentProblemIndex,
    originalPosition?.isBlackToMove ?? false,
  );
  useFlipHeaderButton(toggleFlipped);

  // A submitted problem is the end of the run: there is no next one, and
  // the result screen shows this one.
  const { finish } = session;
  useEffect(() => {
    if (phase === "problem-result") finish();
  }, [phase, finish]);

  // Hand the summary to the result screen once the session ends, replacing
  // this route so "back" cannot re-enter a finished session. `session` is a
  // new object every render, so the ref keeps the hand-off to a single
  // navigation.
  const handedOff = useRef(false);
  useEffect(() => {
    if (phase !== "result" || handedOff.current) return;
    handedOff.current = true;
    const summary = summarizeFenSession(session);
    router.replace({
      pathname: "/practice/fen/result",
      params: serializeFenResultParams(summary, positions.length),
    });
  }, [phase, session, positions.length, router]);

  // Blank while the hand-off to the result screen is in flight.
  if (!originalPosition || phase !== "recreate") {
    return <Screen>{null}</Screen>;
  }

  return (
    // The footer pads the home indicator itself (`BottomBar`).
    <Screen edges={["left", "right"]}>
      <View
        testID="fen-pinned"
        style={[
          styles.pinned,
          { borderBottomColor: scrolled ? colors.rowSeparator : "transparent" },
        ]}
      >
        <Text style={[styles.prompt, { color: colors.mutedForeground }]}>
          {t("fen.session.recreateFromFen")}
        </Text>
        <FenDisplay fen={originalPosition.fen} />
      </View>
      <ScrollView
        contentContainerStyle={styles.content}
        onScroll={onScroll}
        scrollEventThrottle={16}
      >
        <View style={styles.board}>
          <View style={styles.toolsRow}>
            <BoardTools
              boardEmpty={isBoardEmpty(recreatedPosition)}
              onClear={() => session.setRecreatedPosition(EMPTY_BOARD_FEN)}
            />
          </View>
          <FenBoardEditor
            fen={recreatedPosition}
            onFenChange={session.setRecreatedPosition}
            flipped={flipped}
          />
        </View>
      </ScrollView>
      <BottomBar>
        <ModeButtonRow
          secondary={{
            title: t("common.skip"),
            icon: "play-skip-forward",
            onPress: session.skip,
            testID: "skip",
          }}
          primary={{
            title: t("fen.session.submit"),
            onPress: session.submit,
            testID: "submit",
          }}
        />
      </BottomBar>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Pinned over the scrolling column, so it is held as short as it can be:
  // every point it takes comes off the board and palettes in view.
  pinned: {
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  // The web's `gap-6` column.
  content: {
    padding: spacing.lg,
    paddingTop: spacing.md,
    gap: spacing.lg,
  },
  // The web's `text-lg text-muted-foreground mb-3`, a step smaller here
  // since it stays on the screen with the FEN.
  prompt: {
    fontSize: fontSize.sm,
    marginBottom: spacing.xs,
  },
  board: {
    gap: spacing.sm,
  },
  // `flex justify-end mb-2` over the board.
  toolsRow: {
    flexDirection: "row",
    justifyContent: "flex-end",
  },
});
