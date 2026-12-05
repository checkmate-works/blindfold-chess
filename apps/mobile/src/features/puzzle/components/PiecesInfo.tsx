import { StyleSheet, Text, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  fenToPieceList,
  isBlackToMoveFromFen,
} from "@blindfold-chess/features/chess-core";

import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  useTheme,
} from "../../../theme";
import { SideMarker } from "./AttemptHistoryPanel";

/**
 * The web's `PiecesInfo`: a card with the side to move and both sides'
 * pieces as text ("K Q R a1 …"), so the position can be read without the
 * board. The side to move leads with the move tables' disc (`SideMarker`:
 * ○ White, ● Black), so the side reads at a glance. `showSideToMove` leaves the side to move out, as the web does for
 * position memory, where the task is only to recall the position.
 * `frameless` draws the lines alone, for a caller that lays them inside a
 * panel of its own (a puzzle session's covered board).
 */
export function PiecesInfo({
  fen,
  showSideToMove = true,
  frameless = false,
}: {
  fen: string;
  showSideToMove?: boolean;
  frameless?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const pieces = fenToPieceList(fen);
  const blackToMove = isBlackToMoveFromFen(fen);
  const line = (label: string, list: string[]) => (
    <Text style={[styles.text, { color: colors.foreground }]}>
      <Text style={styles.label}>{label}:</Text>{" "}
      {list.length > 0 ? list.join(" ") : t("puzzle.detail.noPieces")}
    </Text>
  );

  return (
    <View
      style={
        frameless
          ? styles.lines
          : [
              styles.lines,
              styles.card,
              { backgroundColor: colors.card, borderColor: colors.border },
            ]
      }
    >
      {showSideToMove ? (
        <View style={styles.sideToMove}>
          <SideMarker black={blackToMove} />
          <Text
            style={[
              styles.text,
              styles.label,
              styles.sideToMoveText,
              { color: colors.foreground },
            ]}
          >
            {blackToMove ? t("puzzle.blackToMove") : t("puzzle.whiteToMove")}
          </Text>
        </View>
      ) : null}
      {line(t("puzzle.detail.whitePiecesLabel"), pieces.white)}
      {line(t("puzzle.detail.blackPiecesLabel"), pieces.black)}
    </View>
  );
}

const styles = StyleSheet.create({
  // `rounded-lg border bg-card p-4 space-y-2`.
  card: {
    borderWidth: 1,
    borderRadius: borderRadius.md,
    padding: spacing.md,
  },
  lines: {
    gap: spacing.sm,
  },
  text: {
    fontSize: fontSize.sm,
    lineHeight: 20,
  },
  label: {
    fontWeight: fontWeight.medium,
  },
  sideToMove: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  // Wraps beside the disc at a large text size rather than pushing past it.
  sideToMoveText: {
    flexShrink: 1,
  },
});
