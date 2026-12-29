import Ionicons from "@react-native-vector-icons/ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import {
  borderRadius,
  fontSize,
  spacing,
  touchTarget,
  useTheme,
} from "../theme";

type BoardPlayOverlayProps = {
  onPress: () => void;
  accessibilityLabel: string;
  testID?: string;
};

/**
 * The web's play overlay over a board that is about to replay moves: the
 * board dimmed, with a large white play button in its middle. Render it as
 * a sibling after the board, inside a wrapper the board fills.
 *
 * The board stays still under it until the player asks, so they can see
 * the position the moves start from before anything moves.
 */
export function BoardPlayOverlay({
  onPress,
  accessibilityLabel,
  testID,
}: BoardPlayOverlayProps) {
  return (
    <View style={styles.overlay}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel}
        testID={testID}
        style={({ pressed }) => [
          styles.button,
          pressed && { transform: [{ scale: 1.1 }] },
        ]}
      >
        <Ionicons name="play" size={48} color="#111111" style={styles.icon} />
      </Pressable>
    </View>
  );
}

type ReplayLinkProps = {
  label: string;
  onPress: () => void;
  testID?: string;
};

/** The small "Replay" link under a board whose moves have been played. */
export function ReplayLink({ label, onPress, testID }: ReplayLinkProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      testID={testID}
      style={styles.replay}
    >
      <Ionicons name="refresh" size={12} color={colors.mutedForeground} />
      <Text style={[styles.replayText, { color: colors.mutedForeground }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // A scrim over the board, not a theme surface: the same on both schemes.
  overlay: {
    ...StyleSheet.absoluteFill,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(0,0,0,0.3)",
    borderRadius: borderRadius.sm,
  },
  button: {
    backgroundColor: "rgba(255,255,255,0.9)",
    borderRadius: borderRadius.full,
    padding: spacing.lg,
  },
  // The triangle's optical centre sits left of its box.
  icon: {
    marginLeft: 4,
  },
  // A 44pt-tall touch target laid out around the small text, rather than
  // the text's own ~18pt with `hitSlop` (34pt in all), which also reached
  // over whatever sits under the link.
  replay: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: spacing.xs,
    minHeight: touchTarget.minSize,
    paddingHorizontal: spacing.sm,
  },
  replayText: {
    fontSize: fontSize.sm,
  },
});
