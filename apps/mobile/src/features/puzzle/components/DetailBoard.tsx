import { useRef, useState, type ComponentRef, type ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { BlurTargetView } from "expo-blur";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { BottomSheet } from "../../../components";
import { HelpHeaderButton } from "../../help/ScreenHelp";
import { HeaderIconButton } from "../../../navigation/HeaderIconButton";
import {
  boardSideInset,
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";
import { ChessBoard } from "../../ai-game/components";
import {
  HideBoardBadge,
  PEEK_MASK_BOTTOM_PILL_AREA,
  PEEK_MASK_PILL_MAX_FONT_SCALE,
  PeekMask,
} from "../../ai-game/components/InlineBoard";
import { PiecesInfo } from "./PiecesInfo";

/**
 * The board at the top of a puzzle's or a featured position-memory
 * problem's detail page, covered the way an AI game's board is in peek
 * mode: under its frosted glass (`PeekMask`), which still shows where the
 * board is and how big, with "Tap to reveal" at its foot. The position as
 * text — the pieces, and for a puzzle the side to move — is written on the
 * glass, which is what a player reads blind, and the web's detail page
 * lays it out the same way.
 *
 * Nothing is counted here: the page is for looking the position over
 * before starting, not a run, so the whole mask opens the board, as in an
 * AI game, and the board is not played on.
 *
 * The glass is the board's size and never grows, so the board keeps its
 * square. A list longer than the room above the pill (many pieces, or a
 * large system text size) is cut off, and the list itself then turns into a
 * "Show all" button that opens the whole of it in a sheet (that label and
 * the pill cap their size, as text that must stay inside the square); a
 * list that fits takes no taps, so a tap on it opens the board like the
 * rest of the glass.
 *
 * The opened board starts facing the side to move, the way the solver will
 * face it. As in an AI game, the eye badge on its bottom-right corner
 * covers it again and the header holds the flip; a covered board has no
 * side to face, so the flip comes only with the opened one, before the
 * help, which stays last so it does not move.
 *
 * The board is an AI game's size, `ChessBoard`'s own (the screen less
 * `boardSideInset` a side, at most 400pt): it reaches out of the page's
 * `spacing.md` padding to 8pt from the screen's edge, as an AI game's
 * reaches out of its session column (`boardBleed`), so the two pages'
 * boards are the same size. A page that pads other than `spacing.md`
 * would need its own bleed.
 *
 * Returns the board and the header's trailing buttons, which the page puts
 * in its `Stack.Screen` options.
 */
export function useDetailBoard({
  fen,
  showSideToMove,
  onHelp,
  testID,
}: {
  fen: string | undefined;
  showSideToMove: boolean;
  onHelp: () => void;
  /** Prefixes the board's and the flip button's ids. */
  testID: string;
}): { board: ReactNode; headerRight: () => ReactNode } {
  const { t } = useTranslation();
  const [revealed, setRevealed] = useState(false);
  // Undefined until the player flips: the side to move of whatever `fen`
  // is, so it is right however late the position arrives.
  const [flippedByPlayer, setFlippedByPlayer] = useState<boolean>();
  const flipped =
    flippedByPlayer ?? (fen !== undefined && isBlackToMoveFromFen(fen));

  const board =
    fen === undefined ? null : (
      <CoveredPositionBoard
        fen={fen}
        flipped={flipped}
        revealed={revealed}
        onReveal={() => setRevealed(true)}
        onHide={() => setRevealed(false)}
        showSideToMove={showSideToMove}
        testID={testID}
      />
    );

  const headerRight = () => (
    <View style={styles.headerButtons}>
      {revealed ? (
        <HeaderIconButton
          icon="swap-vertical"
          accessibilityLabel={t("puzzle.session.flipBoard")}
          onPress={() => setFlippedByPlayer(!flipped)}
          testID={`${testID}-flip`}
        />
      ) : null}
      <HelpHeaderButton onPress={onHelp} />
    </View>
  );

  return { board, headerRight };
}

function CoveredPositionBoard({
  fen,
  flipped,
  revealed,
  onReveal,
  onHide,
  showSideToMove,
  testID,
}: {
  fen: string;
  flipped: boolean;
  revealed: boolean;
  onReveal: () => void;
  onHide: () => void;
  showSideToMove: boolean;
  testID: string;
}) {
  const boardRef = useRef<ComponentRef<typeof View>>(null);
  return (
    <View style={styles.container} testID={testID}>
      <View>
        {/* Always drawn and wrapped, so the glass has a board to blur and
            opening it is only taking the glass away. `movableColor` without
            `playerColor` draws every piece whatever the blindfold piece
            preferences say; without `onMove` nothing is played. */}
        <BlurTargetView ref={boardRef}>
          <ChessBoard
            fen={fen}
            flipped={flipped}
            lastMove={null}
            movableColor={isBlackToMoveFromFen(fen) ? "black" : "white"}
          />
        </BlurTargetView>
        {revealed ? null : (
          <>
            <PeekMask boardRef={boardRef} onReveal={onReveal} pillAtBottom />
            {/* A sibling over the glass rather than its child: the mask is
                one button, which would swallow the list for screen readers
                and could not hold the list's own "Show all" button. */}
            <MaskPieceList fen={fen} showSideToMove={showSideToMove} />
          </>
        )}
        {/* After the board, so the badge stays on top of its corner. */}
        {revealed ? <HideBoardBadge onPress={onHide} /> : null}
      </View>
    </View>
  );
}

/**
 * The piece list written on the glass, above the pill. It is measured
 * against its room: a list that fits sits centred and lets taps through to
 * the mask; one that does not is cut off at the room's foot, with "Show
 * all" under it, and the whole of it becomes the button that opens the
 * list in a sheet.
 */
function MaskPieceList({
  fen,
  showSideToMove,
}: {
  fen: string;
  showSideToMove: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [roomHeight, setRoomHeight] = useState(0);
  const [listHeight, setListHeight] = useState(0);
  const [sheetOpen, setSheetOpen] = useState(false);
  // Stable once cut: "Show all" takes room from the list, so a list too
  // long for the whole room is still too long for what is left.
  const cut = roomHeight > 0 && listHeight > roomHeight;

  const room = (
    <View
      style={[styles.listRoom, cut ? null : styles.listRoomCentred]}
      onLayout={(e) => setRoomHeight(e.nativeEvent.layout.height)}
    >
      <View onLayout={(e) => setListHeight(e.nativeEvent.layout.height)}>
        <PiecesInfo fen={fen} showSideToMove={showSideToMove} frameless />
      </View>
    </View>
  );

  return (
    <>
      <View pointerEvents={cut ? "box-none" : "none"} style={styles.listArea}>
        {cut ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("puzzle.detail.showAllPieces")}
            onPress={() => setSheetOpen(true)}
            style={({ pressed }) => [
              styles.listButton,
              pressed ? { backgroundColor: colors.muted } : null,
            ]}
          >
            {room}
            <Text
              maxFontSizeMultiplier={PEEK_MASK_PILL_MAX_FONT_SCALE}
              style={[styles.showAll, { color: colors.linkPrimary }]}
            >
              {t("puzzle.detail.showAllPieces")}
            </Text>
          </Pressable>
        ) : (
          room
        )}
      </View>
      <BottomSheet
        visible={sheetOpen}
        onClose={() => setSheetOpen(false)}
        title={t("puzzle.detail.piecesTitle")}
      >
        <PiecesInfo fen={fen} showSideToMove={showSideToMove} frameless />
      </BottomSheet>
    </>
  );
}

const styles = StyleSheet.create({
  headerButtons: {
    flexDirection: "row",
  },
  // Out of the page's `spacing.md` padding to `boardSideInset` from the
  // screen's edge, where an AI game's board reaches (see `useDetailBoard`).
  container: {
    alignItems: "center",
    marginHorizontal: boardSideInset - spacing.md,
  },
  // The glass above the pill.
  listArea: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: PEEK_MASK_BOTTOM_PILL_AREA,
    left: 0,
    padding: spacing.sm,
  },
  listButton: {
    flex: 1,
    gap: spacing.xs,
    borderRadius: borderRadius.sm,
  },
  listRoom: {
    flex: 1,
    overflow: "hidden",
    padding: spacing.sm,
  },
  listRoomCentred: {
    justifyContent: "center",
  },
  showAll: {
    alignSelf: "center",
    paddingBottom: spacing.xs,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
});
