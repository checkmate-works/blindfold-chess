import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useTranslation } from "react-i18next";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { ChessBoard } from "../../ai-game/components";
import {
  borderRadius,
  touchTarget,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";

/**
 * The web's "Show Board" accordion for a puzzle: closed by default, and
 * opening it draws the whole position — every piece, whatever the
 * blindfold board preferences say — facing `initialFlipped`'s side, and
 * turned round by the flip button its header gains while open. `onOpen`
 * runs on each opening, which the session counts as a peek.
 *
 * With `onMove`, the opened board is played on as the web's is: a tap on one
 * of the side to move's pieces and then its destination, or a drag, hands
 * the legal move in SAN to `onMove`, like an answer typed on the keypad.
 */
export function BoardAccordion({
  fen,
  initialFlipped,
  lastMove = null,
  onOpen,
  onMove,
  onDragActiveChange,
  maxSize,
  testID,
}: {
  fen: string;
  /** Whether the board starts seen from black's side. */
  initialFlipped: boolean;
  lastMove?: { from: string; to: string } | null;
  onOpen?: () => void;
  /** Makes the opened board playable; leave it unset once nothing is to be answered. */
  onMove?: (san: string) => void;
  /** See `ChessBoard`'s `onDragActiveChange`. */
  onDragActiveChange?: (active: boolean) => void;
  /** Caps the board's width (see `ChessBoard`'s `maxSize`). */
  maxSize?: number;
  testID?: string;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const [flipped, setFlipped] = useState(initialFlipped);

  return (
    <View style={[styles.frame, { borderColor: colors.border }]}>
      <View style={[styles.headerRow, { backgroundColor: colors.card }]}>
        <Pressable
          onPress={() => {
            if (!open) onOpen?.();
            setOpen(!open);
          }}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          testID={testID}
          style={({ pressed }) => [styles.header, pressed && { opacity: 0.7 }]}
        >
          <Text style={[styles.title, { color: colors.foreground }]}>
            {t("puzzle.session.showBoard")}
          </Text>
          <Ionicons
            name={open ? "chevron-up" : "chevron-down"}
            size={18}
            color={colors.mutedForeground}
          />
        </Pressable>
        {/* Beside the toggle, not inside it, so a flip never folds the
            board away; only while open, since a closed board has no side
            to face. */}
        {open && (
          <Pressable
            onPress={() => setFlipped((f) => !f)}
            accessibilityRole="button"
            accessibilityLabel={t("puzzle.session.flipBoard")}
            testID={testID ? `${testID}-flip` : undefined}
            style={({ pressed }) => [
              styles.flip,
              pressed && { backgroundColor: colors.muted },
            ]}
          >
            <Ionicons
              name="swap-vertical"
              size={20}
              color={colors.foreground}
            />
          </Pressable>
        )}
      </View>
      {open && (
        <View style={styles.body}>
          <ChessBoard
            fen={fen}
            flipped={flipped}
            lastMove={lastMove}
            maxSize={maxSize}
            onMove={onMove}
            // The side to move, not the side the board faces: a flipped
            // board still answers for the player.
            movableColor={isBlackToMoveFromFen(fen) ? "black" : "white"}
            onDragActiveChange={onDragActiveChange}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    overflow: "hidden",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  header: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
  },
  flip: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    alignItems: "center",
    justifyContent: "center",
  },
  title: {
    fontSize: fontSize.md,
    fontWeight: fontWeight.medium,
  },
  body: {
    alignItems: "center",
    paddingVertical: spacing.sm,
  },
});
