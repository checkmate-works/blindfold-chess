import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { Button } from "../../../components";
import { ChessBoard } from "../../ai-game/components";
import { useChessBoardSize } from "../../ai-game/components/ChessBoard";
import { HideBoardBadge } from "../../ai-game/components/InlineBoard";
import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";
import { PiecesInfo } from "./PiecesInfo";

/**
 * A puzzle session's board, always in its place above the keypad as an AI
 * game's and recall's are, so the keypad stays where it is whether or not
 * the player looks. A puzzle's and a featured position's detail page show
 * their position under the same cover (`DetailBoard`), unplayed.
 *
 * Covered, the board's square holds the puzzle as text instead: the side
 * to move and both sides' pieces (`PiecesInfo`), which is all a player
 * solving blind has to go on, and so belongs where the position is rather
 * than in a card of its own that the board would have to shrink for. The
 * cover is not a button, unlike an AI game's mask: a peek counts against
 * the run's EXP, and a player reading the list with a finger on it must
 * not be charged one. Only "Show Board" at its foot opens the board
 * (`onReveal`, which the session counts as a peek).
 *
 * Opened, the board draws every piece plainly whatever the blindfold piece
 * preferences say (`movableColor` and no `playerColor`; see `ChessBoard`),
 * and with `onMove` it is played on, graded like a move from the keypad.
 * The side that may move is the side to move in `fen`, not the side the
 * board faces, so a board the player has flipped still answers for them.
 * It stays open until the session covers it again: a right move does not
 * close it, as it does not on the web, so solving on the board costs one
 * peek however many moves the line has.
 *
 * The cover is as large as the board and no smaller. At a large system
 * text size a long piece list can need more than the square, and then the
 * cover grows downwards rather than cut the list off.
 *
 * With `onHide`, the opened board carries an AI game's eye badge on its
 * bottom-right corner, which covers it again where the player is looking.
 *
 * `solved` lays "Correct!" over whichever of the two is showing, where the
 * player is looking when the last move goes in.
 */
export function PuzzleBoard({
  fen,
  piecesFen,
  flipped,
  lastMove = null,
  revealed,
  onReveal,
  onHide,
  onMove,
  onDragActiveChange,
  solved = false,
  showSideToMove = true,
  maxSize,
}: {
  /** The position now, for the opened board. */
  fen: string;
  /** The puzzle's starting position, listed on the cover. */
  piecesFen: string;
  flipped: boolean;
  lastMove?: { from: string; to: string } | null;
  revealed: boolean;
  onReveal: () => void;
  /** Covers the opened board again, from the eye badge on its corner. */
  onHide?: () => void;
  /** Makes the opened board playable; leave it unset once nothing is to be answered. */
  onMove?: (san: string) => void;
  /** See `ChessBoard`'s `onDragActiveChange`. */
  onDragActiveChange?: (active: boolean) => void;
  solved?: boolean;
  /** Whether the cover names the side to move (`PiecesInfo`'s). */
  showSideToMove?: boolean;
  /** Caps the board's side (see `ChessBoard`'s `maxSize`). */
  maxSize?: number;
}) {
  const { t } = useTranslation();
  const { colors, feedbackColors } = useTheme();
  const size = useChessBoardSize(maxSize);

  return (
    <View style={styles.container}>
      <View>
        {revealed ? (
          <ChessBoard
            fen={fen}
            flipped={flipped}
            lastMove={lastMove}
            maxSize={maxSize}
            onMove={onMove}
            movableColor={isBlackToMoveFromFen(fen) ? "black" : "white"}
            onDragActiveChange={onDragActiveChange}
          />
        ) : (
          <View
            testID="puzzle-board-cover"
            style={[
              styles.cover,
              {
                width: size,
                minHeight: size,
                backgroundColor: colors.card,
                borderColor: colors.panelBorder,
              },
            ]}
          >
            <View style={styles.pieces}>
              <PiecesInfo
                fen={piecesFen}
                showSideToMove={showSideToMove}
                frameless
              />
            </View>
            <Button
              title={t("puzzle.session.showBoard")}
              icon="eye-outline"
              variant="outline"
              size="sm"
              onPress={onReveal}
              disabled={solved}
              testID="puzzle-show-board"
            />
          </View>
        )}
        {/* After the board, so the badge stays on top of its corner. */}
        {revealed && onHide ? <HideBoardBadge onPress={onHide} /> : null}
        {solved ? (
          <View pointerEvents="none" style={styles.solved}>
            <Text
              accessibilityLiveRegion="polite"
              testID="puzzle-feedback"
              style={[
                styles.solvedChip,
                {
                  color: feedbackColors.success,
                  backgroundColor: colors.card,
                  borderColor: colors.panelBorder,
                },
              ]}
            >
              {t("puzzle.session.correct")}
            </Text>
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
  cover: {
    alignItems: "center",
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: 1,
    borderRadius: borderRadius.sm,
  },
  // Takes the room above the button, with the list centred in it.
  pieces: {
    flexGrow: 1,
    alignSelf: "stretch",
    justifyContent: "center",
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
  solvedChip: {
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderWidth: 1,
    borderRadius: borderRadius.full,
    overflow: "hidden",
    fontSize: fontSize.lg,
    fontWeight: fontWeight.semibold,
  },
});
