import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  Text,
} from "react-native";

import {
  borderRadius,
  fontSize,
  fontWeight,
  spacing,
  touchTarget,
  useTheme,
} from "../../../theme";

type Props = {
  /** What the button says, drawn only while `emphasized`; always read out. */
  label: string;
  /**
   * The player is stuck on this move: the icon grows into a filled pill
   * that names itself.
   */
  emphasized: boolean;
  onPress: () => void;
  testID?: string;
};

/** How far the pill grows when it first appears, and back. */
const POP_SCALE = 1.15;
const POP_MS = 140;

/**
 * The pill's drawn height. It sits beside the opponent chip, so it reaches
 * the touch minimum by drawn width and by `hitSlop` above and below only,
 * never toward the chip. The icon is drawn at the full touch size.
 */
const PILL_HEIGHT = 36;

/**
 * Recall's "I don't know", kept in the progress row above the board so the
 * board can take the whole width (the footer it sat in before cost the
 * board the height of a large button).
 *
 * @description
 * Most of the time it is a bare question-mark icon: it is pressed rarely,
 * and a labelled button on every move would draw the eye away from the
 * keypad. An icon that small is easy to overlook just when it is needed,
 * so once the player has got the current move wrong `emphasized` times,
 * it turns into a filled primary pill with its label, popping once as it
 * does (not under Reduce Motion), so the way out is seen without having
 * been looked for. The pill goes back to the icon when the game moves on.
 */
export function DontKnowButton({ label, emphasized, onPress, testID }: Props) {
  const { colors } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const wasEmphasized = useRef(emphasized);

  useEffect(() => {
    const turned = emphasized && !wasEmphasized.current;
    wasEmphasized.current = emphasized;
    if (!turned) return;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      Animated.sequence([
        Animated.timing(scale, {
          toValue: POP_SCALE,
          duration: POP_MS,
          useNativeDriver: true,
        }),
        Animated.spring(scale, {
          toValue: 1,
          friction: 4,
          useNativeDriver: true,
        }),
      ]).start();
    });
    return () => {
      cancelled = true;
    };
  }, [emphasized, scale]);

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        hitSlop={emphasized ? PILL_HIT_SLOP : undefined}
        testID={testID}
        style={({ pressed }) =>
          emphasized
            ? [
                styles.pill,
                {
                  backgroundColor: colors.primary,
                  opacity: pressed ? 0.8 : 1,
                },
              ]
            : [
                styles.icon,
                {
                  backgroundColor: pressed ? colors.muted : "transparent",
                },
              ]
        }
      >
        <Ionicons
          name={emphasized ? "help-circle" : "help-circle-outline"}
          size={emphasized ? 18 : 26}
          color={emphasized ? colors.primaryForeground : colors.foreground}
        />
        {emphasized && (
          <Text
            numberOfLines={1}
            style={[styles.label, { color: colors.primaryForeground }]}
          >
            {label}
          </Text>
        )}
      </Pressable>
    </Animated.View>
  );
}

const PILL_SLOP = (touchTarget.actionSize - PILL_HEIGHT) / 2;
const PILL_HIT_SLOP = { top: PILL_SLOP, bottom: PILL_SLOP };

const styles = StyleSheet.create({
  icon: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.xs,
    minHeight: PILL_HEIGHT,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.full,
  },
  label: {
    fontSize: fontSize.sm,
    fontWeight: fontWeight.semibold,
  },
});
