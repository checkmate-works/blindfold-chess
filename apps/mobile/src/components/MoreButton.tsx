import Ionicons from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet } from "react-native";

import { borderRadius, touchTarget, useTheme } from "../theme";

type Props = {
  /** Whose or what's actions it opens: the glyph is not read out. */
  accessibilityLabel: string;
  onPress: () => void;
  testID?: string;
};

/**
 * The "⋯" at the end of a row or a heading, which opens the actions for what
 * the row is about: Report and Block for another member, Edit and Delete for
 * the viewer's own comment. Muted, so that it does not compete with the row.
 */
export function MoreButton({ accessibilityLabel, onPress, testID }: Props) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed ? colors.muted : "transparent" },
      ]}
    >
      <Ionicons
        name="ellipsis-horizontal"
        size={20}
        color={colors.mutedForeground}
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
