import { StyleSheet, Text, View } from "react-native";

import { PIECE_BUTTONS } from "@blindfold-chess/features/ai-game/notation-input";
import { isBlackToMoveFromFen } from "@blindfold-chess/features/chess-core";

import { useGamePreferences } from "../../../lib/game-preferences";
import { fontSize, fontWeight, spacing, useTheme } from "../../../theme";
import { ChessPiece } from "../components/ChessPiece";
import { typedKeys } from "./examples";

/** A drawn key's side: smaller than the keypad's 44pt, so a row fits beside its text. */
const KEY_SIZE = 32;
/** The piece icon inside a 32pt key, as the keypad's 24pt icon is inside 44pt. */
const PIECE_ICON_SIZE = 18;
/**
 * The labels follow the system text size only this far: at 1.3x the 16pt
 * letters still sit inside a 32pt key (the keypad caps its own the same
 * way). The row is hidden from screen readers, so the cap costs no one the
 * text; the description beside it carries the keys in its label.
 */
const KEY_LABEL_MAX_FONT_SCALE = 1.3;
/** The keypad's `Key` corner. */
const KEY_RADIUS = 6;

/**
 * Keys to press (押すキーの並び): a typed move drawn as the row of SAN keypad
 * keys that types it, for the keyboard help's examples and the practice's
 * answer. A picture: the keys take no touches.
 *
 * @description
 * The help teaches the keypad, not the notation. A SAN string alone ("Nxd4")
 * leaves the player to work out that N is the knight's key, x the × key
 * and = the promotion key; drawing the keys as the keypad draws them puts
 * the very keys in front of the player. So each key looks like the
 * keypad's `Key` (border, fill, corner), a piece key shows the piece icon in
 * the colour of the side to move in `fen` (its letter when the player set
 * the keypad to letters, `buttonInputPieceLabel`), `x` is drawn as the ×
 * on its key, and a castling is one wide key, as on the keypad.
 *
 * Not taken: the SAN beside its description in a table (it is the
 * notation, not the keys), and `ButtonInput`'s `demo` animating the presses
 * (the keypad is about 300pt tall, too tall to sit beside a page's list of
 * examples, and it does not light the key being pressed).
 *
 * Hidden from screen readers (`accessibilityElementsHidden`,
 * `importantForAccessibility="no-hide-descendants"`): the keys one by one
 * read as noise, and the row that holds this picture carries the
 * description and the typed move as its label.
 */
export function KeyCaps({ typed, fen }: { typed: string; fen: string }) {
  const { colors } = useTheme();
  const { preferences } = useGamePreferences();
  const showIcons = preferences.buttonInputPieceLabel !== "text";
  const pieceColor = isBlackToMoveFromFen(fen) ? "b" : "w";
  return (
    <View
      style={styles.row}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {typedKeys(typed).map((key, index) => {
        const piece = PIECE_BUTTONS.find(({ char }) => char === key);
        return (
          <View
            key={`${index}-${key}`}
            style={[
              styles.key,
              key.length > 1 && styles.wide,
              {
                borderColor: colors.border,
                backgroundColor: colors.background,
              },
            ]}
          >
            {piece && showIcons ? (
              <ChessPiece
                type={piece.type}
                color={pieceColor}
                size={PIECE_ICON_SIZE}
              />
            ) : (
              <Text
                maxFontSizeMultiplier={KEY_LABEL_MAX_FONT_SCALE}
                style={[
                  styles.label,
                  key.length > 1 && styles.labelSmall,
                  { color: colors.foreground },
                ]}
              >
                {key === "x" ? "×" : key}
              </Text>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: spacing.xs },
  key: {
    width: KEY_SIZE,
    height: KEY_SIZE,
    borderRadius: KEY_RADIUS,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  // A castling key, sized to its label like the keypad's.
  wide: {
    width: "auto",
    minWidth: KEY_SIZE,
    paddingHorizontal: spacing.sm,
  },
  label: { fontSize: fontSize.md, fontWeight: fontWeight.bold },
  labelSmall: { fontSize: fontSize.xs },
});
