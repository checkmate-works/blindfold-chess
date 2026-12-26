import { StyleSheet, View } from "react-native";
import type { PieceDisplay } from "@blindfold-chess/features/board-display";
import { ChessPieceIcon } from "@blindfold-chess/icons";

/**
 * One piece as the blindfold settings have it drawn: the piece, a ghost of a
 * hidden one, a stone, or nothing. Shared by the board a game is played and
 * reviewed on and the timeline's thumbnails, so a game looks the same on both.
 */
export function PieceGlyph({
  display,
  size,
}: {
  display: PieceDisplay;
  size: number;
}) {
  if (display.kind === "absent") return null;
  if (display.kind === "circle") {
    const stone = size * 0.75;
    return (
      <View
        style={[
          styles.stone,
          {
            width: stone,
            height: stone,
            borderRadius: stone / 2,
            backgroundColor: display.color === "w" ? "#ffffff" : "#1f1f1f",
            opacity: display.faint ? 0.35 : 1,
          },
        ]}
      />
    );
  }
  return (
    <View
      style={[styles.pieceContainer, display.kind === "ghost" && styles.ghost]}
    >
      <ChessPieceIcon type={display.type} color={display.color} size={size} />
    </View>
  );
}

const styles = StyleSheet.create({
  pieceContainer: {
    alignItems: "center",
    justifyContent: "center",
  },
  ghost: {
    opacity: 0.35,
  },
  stone: {
    borderWidth: 1,
    borderColor: "#555555",
  },
});
