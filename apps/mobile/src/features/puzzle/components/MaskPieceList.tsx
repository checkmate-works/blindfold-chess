import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";

import { BottomSheet } from "../../../components";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";
import {
  PEEK_MASK_BOTTOM_PILL_AREA,
  PEEK_MASK_PILL_MAX_FONT_SCALE,
} from "../../ai-game/components/InlineBoard";
import { PiecesInfo } from "./PiecesInfo";

/**
 * The piece list written on a board's frosted glass (`PeekMask` with
 * `pillAtBottom`), above the pill: a puzzle's or featured position's detail
 * page (`DetailBoard`) and a puzzle session (`PuzzleBoard`). Drawn as the
 * glass's sibling, laid over it, rather than its child: the mask may be one
 * button, which would swallow the list for screen readers and could not
 * hold the list's own "Show all" button.
 *
 * It is measured against its room: a list that fits sits centred and lets
 * taps through to what is under it; one that does not is cut off at the
 * room's foot, with "Show all" under it, and the whole of it becomes the
 * button that opens the list in a sheet. The glass is the board's size and
 * never grows, so the board keeps its square however long the list is.
 */
export function MaskPieceList({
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
