import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, type RefObject } from "react";
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  View,
  type ViewInstance,
} from "react-native";

import { useTheme, touchTarget, borderRadius } from "../theme";

type Props = {
  icon: keyof typeof Ionicons.glyphMap;
  accessibilityLabel: string;
  onPress: () => void;
  testID?: string;
  /**
   * The button stands for something that is now done or in effect (the AI
   * game's rank goal, met by the settings chosen). See the component.
   */
  active?: boolean;
  /**
   * Something new waits behind the button (unread notifications): a dot at
   * the glyph's top trailing corner. The caller's `accessibilityLabel` says
   * so too, since the dot is not read out.
   */
  badge?: boolean;
  /**
   * Registers this button as a help spotlight target
   * (`useSpotlightTarget`'s result, registered with `aboveStage`).
   */
  spotlightTarget?: {
    ref: RefObject<ViewInstance | null>;
    onLayout: () => void;
  };
};

/** How far the glyph grows when the button turns active, and back. */
const POP_SCALE = 1.3;
const POP_MS = 140;

/**
 * An icon button for the native header's trailing slot (help, share, …).
 * The glyph is ink (`colors.foreground`), the header's tint, like the back
 * chevron; the hit area is 44pt on iOS and 48dp on Android.
 *
 * @description
 * An `active` button draws its glyph in `colors.success`, the colour the
 * app's done mark is filled with, and the caller passes the glyph's filled
 * form with it (`ribbon` for `ribbon-outline`). The shape changes as well as
 * the colour, as iOS's own outline-to-fill toggles do, so the state reads
 * without telling the colours apart.
 *
 * A `badge` is a dot in `colors.destructive`, without a number: the OS's own
 * mark for something unread (an app icon's badge, Mail's unread dot) is red,
 * and the web's notification bell is red too. A number is left out because
 * the player only needs to know that there is something to open. The play
 * tab's grey badge is a different thing — a reminder of a paused game, not
 * news.
 *
 * Turning active while on screen pops the glyph once (it grows and settles
 * back), so a setting changed below that brings the state about is seen to.
 * Being active from the first render does not pop, nor does turning
 * inactive, and Reduce Motion skips it. It makes no vibration: the change is
 * the consequence of a choice made in a picker, which the app keeps silent
 * (`lib/haptics.ts`).
 */
export function HeaderIconButton({
  icon,
  accessibilityLabel,
  onPress,
  testID,
  active = false,
  badge = false,
  spotlightTarget,
}: Props) {
  const { colors } = useTheme();
  const scale = useRef(new Animated.Value(1)).current;
  const wasActive = useRef(active);

  useEffect(() => {
    const turnedActive = active && !wasActive.current;
    wasActive.current = active;
    if (!turnedActive) return;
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
  }, [active, scale]);

  return (
    <Pressable
      ref={spotlightTarget?.ref}
      onLayout={spotlightTarget?.onLayout}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed ? colors.muted : "transparent" },
      ]}
    >
      <Animated.View style={{ transform: [{ scale }] }}>
        <Ionicons
          name={icon}
          size={24}
          color={active ? colors.success : colors.foreground}
        />
        {badge ? (
          <View
            testID={testID ? `${testID}-badge` : undefined}
            style={[styles.badge, { backgroundColor: colors.destructive }]}
          />
        ) : null}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    width: touchTarget.actionSize,
    height: touchTarget.actionSize,
    borderRadius: borderRadius.button,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: 1,
    right: 0,
    width: 9,
    height: 9,
    borderRadius: 4.5,
  },
});
