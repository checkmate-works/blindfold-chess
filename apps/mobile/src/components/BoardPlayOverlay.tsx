import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { borderRadius, fontSize, spacing, useTheme } from "../theme";

type BoardPlayOverlayProps = {
  /** Omitted for a still picture (a setup demo): the button takes no tap. */
  onPress?: () => void;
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
  const icon = (
    <Ionicons name="play" size={48} color="#111111" style={styles.icon} />
  );
  return (
    <View style={styles.overlay} pointerEvents={onPress ? "auto" : "none"}>
      {onPress ? (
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
          {icon}
        </Pressable>
      ) : (
        <View style={styles.button}>{icon}</View>
      )}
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
      hitSlop={8}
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
  replay: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    gap: spacing.xs,
  },
  replayText: {
    fontSize: fontSize.sm,
  },
});
