import { useRef, type ComponentRef } from "react";
import { StyleSheet, Text, View } from "react-native";
import { BlurTargetView } from "expo-blur";
import { useTranslation } from "react-i18next";

import type { Side } from "@blindfold-chess/types";

import { CelebrationMark } from "../../../components";
import { useLiveRegion } from "../../../lib/live-region";
import { ChessBoard } from "../../ai-game/components";
import { HideBoardBadge, PeekMask } from "../../ai-game/components/InlineBoard";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";
import { MaskPieceList } from "./MaskPieceList";

/**
 * A puzzle session's board, always in its place above the keypad as an AI
 * game's and recall's are, so the keypad stays where it is whether or not
 * the player looks.
 *
 * Covered, it is under the same frosted glass as an AI game's peek and a
 * puzzle's detail page (`PeekMask`): the board shows through as a blurred
 * square, so its place and size are plain, and the puzzle is written on
 * the glass as text — the side to move and both sides' pieces
 * (`MaskPieceList`), which is all a player solving blind has to go on, and
 * so belongs where the position is rather than in a card of its own that
 * the board would have to shrink for.
 *
 * Unlike an AI game's mask and the detail page's, the glass is not a
 * button: a peek counts against the run's EXP, and a player reading the
 * list with a finger on it must not be charged one. Only the "Show Board"
 * pill at its foot opens the board (`onReveal`, which the session counts
 * as a peek). A list too long for the glass is cut off and opens whole in
 * a sheet, which shows the list and not the board, so it costs nothing.
 *
 * The board under the glass is always drawn, so opening it only takes the
 * glass away and never remounts it. Opened, it draws every piece plainly
 * whatever the blindfold piece preferences say (`movableColor` and no
 * `playerColor`; see `ChessBoard`), and with `onMove` it is played on,
 * graded like a move from the keypad; covered, it takes no moves. It stays
 * open until the session covers it again: a right move does not close it,
 * as it does not on the web, so solving on the board costs one peek however
 * many moves the line has. The eye badge on its corner (`onHide`) covers
 * it again, as in an AI game and on the detail page; covering is free.
 *
 * `solved` lays "Correct!" over whichever of the two is showing, where the
 * player is looking when the last move goes in, and greys the pill out.
 */
export function PuzzleBoard({
  fen,
  piecesFen,
  flipped,
  movableColor,
  lastMove = null,
  revealed,
  onReveal,
  onHide,
  onMove,
  onDragActiveChange,
  solved = false,
  maxSize,
}: {
  /** The position now, for the opened board. */
  fen: string;
  /** The puzzle's starting position, listed on the glass. */
  piecesFen: string;
  flipped: boolean;
  /** The solver's side, whose pieces the opened board moves, however it is flipped. */
  movableColor: Side;
  lastMove?: { from: string; to: string } | null;
  revealed: boolean;
  onReveal: () => void;
  /** Covers the opened board again; without it there is no badge. */
  onHide?: () => void;
  /** Makes the opened board playable; leave it unset once nothing is to be answered. */
  onMove?: (san: string) => void;
  /** See `ChessBoard`'s `onDragActiveChange`. */
  onDragActiveChange?: (active: boolean) => void;
  solved?: boolean;
  /** Caps the board's side (see `ChessBoard`'s `maxSize`). */
  maxSize?: number;
}) {
  const { t } = useTranslation();
  const { colors, feedbackColors } = useTheme();
  const boardRef = useRef<ComponentRef<typeof View>>(null);
  const solvedRegion = useLiveRegion(
    solved ? t("puzzle.session.correct") : null,
  );

  return (
    <View style={styles.container}>
      <View>
        <BlurTargetView ref={boardRef}>
          <ChessBoard
            fen={fen}
            flipped={flipped}
            lastMove={lastMove}
            maxSize={maxSize}
            onMove={revealed ? onMove : undefined}
            movableColor={movableColor}
            onDragActiveChange={onDragActiveChange}
          />
        </BlurTargetView>
        {revealed ? null : (
          <View
            testID="puzzle-board-cover"
            pointerEvents="box-none"
            style={StyleSheet.absoluteFill}
          >
            <PeekMask
              boardRef={boardRef}
              onReveal={onReveal}
              pillAtBottom
              pillOnly={{
                label: t("puzzle.session.showBoard"),
                disabled: solved,
                testID: "puzzle-show-board",
              }}
            />
            <MaskPieceList fen={piecesFen} showSideToMove />
          </View>
        )}
        {/* After the board, so the badge stays on top of its corner. */}
        {revealed && onHide ? <HideBoardBadge onPress={onHide} /> : null}
        {solved ? (
          <View pointerEvents="none" style={styles.solved}>
            <View
              style={[
                styles.solvedChip,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.panelBorder,
                },
              ]}
            >
              <CelebrationMark size={20} />
              <Text
                {...solvedRegion}
                testID="puzzle-feedback"
                style={[styles.solvedText, { color: feedbackColors.success }]}
              >
                {t("puzzle.session.correct")}
              </Text>
            </View>
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: "center",
  },
  solved: {
    position: "absolute",
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: "center",
    justifyContent: "center",
  },
  // The popper before the words, as the web's solved chip.
  solvedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.full,
    overflow: "hidden",
  },
  solvedText: {
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
  },
});
