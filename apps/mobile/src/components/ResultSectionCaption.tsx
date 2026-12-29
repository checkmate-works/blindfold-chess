import Ionicons from "@react-native-vector-icons/ionicons";
import type { IoniconsIconName } from "@react-native-vector-icons/ionicons";
import { StyleSheet, Text, View } from "react-native";

import { fontSize, fontWeight, spacing, useTheme } from "../theme";

/**
 * The heading over each part of a result that stands on the page rather
 * than in a panel: the score, a board, a list of moves. 14pt medium in the
 * muted grey, announced as a header, with the part right under it.
 *
 * Position memory's result (score, original, the player's board) and the
 * game review's result (score, by move, moves) are headed with it, so the
 * two read alike and their parts read as siblings.
 *
 * `icon` sits before the text in the same grey. It names what a list holds
 * at a glance, where the parts beside it are told apart by their shape (a
 * bar, a board) without one. `hint`, smaller and at the right end, says
 * what tapping the part does.
 */
export function ResultSectionCaption({
  children,
  icon,
  hint,
}: {
  children: string;
  icon?: IoniconsIconName;
  hint?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <View style={styles.title}>
        {icon && (
          <Ionicons name={icon} size={16} color={colors.mutedForeground} />
        )}
        <Text
          accessibilityRole="header"
          style={[styles.caption, { color: colors.mutedForeground }]}
        >
          {children}
        </Text>
      </View>
      {hint !== undefined && (
        <Text style={[styles.hint, { color: colors.mutedForeground }]}>
          {hint}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  title: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    flexShrink: 1,
  },
  caption: {
    flexShrink: 1,
    fontSize: fontSize.sm,
    fontWeight: fontWeight.medium,
  },
  hint: {
    flexShrink: 1,
    fontSize: fontSize.xs,
    textAlign: "right",
  },
});
