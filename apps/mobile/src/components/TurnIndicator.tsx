import { StyleSheet, Text, View } from "react-native";
import type { ResolvedBoardOrientation } from "@blindfold-chess/types";

import { fontSize, fontWeight, spacing, useTheme } from "../theme";

type TurnIndicatorProps = {
  /** The side the board is seen from, which is the side to move. */
  side: ResolvedBoardOrientation;
  /**
   * The words beside the dot. Each module has its own "White to move" in
   * its i18n namespace, and they are not worded alike in every language, so
   * the module passes its own.
   */
  label: string;
  /**
   * Keeps the row's height but shows nothing — during a countdown, so a
   * random orientation is not known before the clock starts. The web blurs
   * it; React Native has no blur without another native module.
   */
  hidden?: boolean;
  /**
   * How far the dot stands from the words: `"theme"` 4pt, `"web"` the web's
   * `gap-2` (8pt). The two modules that draw this row were ported at
   * different times and each kept its own spacing, so the variant holds
   * both until the spacing is settled for every module at once. The dot
   * itself is the same in both.
   */
  variant?: "theme" | "web";
};

/**
 * "White to move" / "Black to move" above a board the player taps: a 20pt
 * dot in the side's colour (the web's `w-5 h-5 rounded-full border-2`) and
 * the words at 14 medium in the muted colour. It says which way the board is
 * turned, since a board without coordinates does not show it.
 */
export function TurnIndicator({
  side,
  label,
  hidden = false,
  variant = "theme",
}: TurnIndicatorProps) {
  const { colors } = useTheme();
  const white = side === "white";
  const dot = {
    // The theme's side colours, not the card and text colours: in dark mode
    // the card is dark and the text light, so White's dot came out dark and
    // Black's light, the opposite of the side named beside it.
    backgroundColor: white ? colors.sideWhite : colors.sideBlack,
    borderColor: colors.foreground,
  };

  return (
    <View
      style={[
        styles.row,
        variant === "web" ? styles.webGap : styles.themeGap,
        hidden && styles.hidden,
      ]}
    >
      <View style={[styles.dot, dot]} />
      <Text style={[styles.label, { color: colors.mutedForeground }]}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
  },
  themeGap: {
    gap: spacing.xs,
  },
  webGap: {
    gap: spacing.sm,
  },
  dot: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  hidden: {
    opacity: 0,
  },
});
