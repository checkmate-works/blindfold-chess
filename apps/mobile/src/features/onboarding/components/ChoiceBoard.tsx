import { StyleSheet, View } from "react-native";

import {
  STATIC_BOARD_RADIUS,
  StaticBoard,
} from "../../../components/StaticBoard";
import { useFenSquares } from "../../../components/use-fen-squares";
import { useTheme } from "../../../theme";

/**
 * A position drawn as a picture for the onboarding chat: on a starting-
 * position card, and smaller on the player's bubble once it is chosen.
 * Built like the practice cards' preview board: no coordinate letters, and
 * a `panelBorder` frame of its own, which also keeps the board's edge from
 * sinking into the blue of the player's bubble. Decorative: the card or
 * bubble around it carries the words.
 *
 * `horizontalInset={0}` fixes the size on the first frame (the board is the
 * smaller of `size` and the window's width, so always `size` here); without
 * it `StaticBoard` draws no squares until `onLayout` reports a width.
 */
export function ChoiceBoard({ fen, size }: { fen: string; size: number }) {
  const { colors } = useTheme();
  const renderSquare = useFenSquares(fen);
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      style={[
        styles.frame,
        {
          width: size + 2,
          height: size + 2,
          borderColor: colors.panelBorder,
        },
      ]}
    >
      <StaticBoard
        maxSize={size}
        horizontalInset={0}
        showCoordinates={false}
        renderSquare={renderSquare}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    borderWidth: 1,
    borderRadius: STATIC_BOARD_RADIUS + 1,
  },
});
