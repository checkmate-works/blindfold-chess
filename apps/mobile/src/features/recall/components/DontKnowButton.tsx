import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef } from "react";
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
} from "react-native";

import { DONT_KNOW_PROMPT_THRESHOLD } from "@blindfold-chess/features/recall";

import { borderRadius, touchTarget, useTheme } from "../../../theme";

/**
 * Wrong attempts on the current move from which the bulb is filled in to
 * stand out, in recall and in a puzzle alike. One below the shared
 * `DONT_KNOW_PROMPT_THRESHOLD`, at which recall's label becomes "Show
 * answer": the icon is easy to miss, so it is pointed out one wrong move
 * before recall offers the answer, while the player may still want to keep
 * trying.
 */
export const DONT_KNOW_EMPHASIS_THRESHOLD = DONT_KNOW_PROMPT_THRESHOLD - 1;

type Props = {
  /** What a screen reader says: "I don't know", "Show answer" or "Hint". */
  label: string;
  /** The player is stuck on this move: the glyph fills in and pops. */
  emphasized: boolean;
  onPress: () => void;
  testID?: string;
};

/** How far the glyph grows when it fills in, and back. */
const POP_SCALE = 1.35;
const POP_MS = 140;

/** The filled disc drawn behind the glyph once it is emphasized. */
const DISC_SIZE = 32;

/**
 * Recall's "I don't know" and a puzzle's "Hint", a light bulb in the
 * header, drawn as `HeaderIconButton` draws its glyphs. Both give the
 * player the move they are stuck on and let them go on from the next one,
 * so the two sessions offer it with one glyph in one place. It is in the
 * header so the column under it can give the board the whole width. It is
 * not a question mark: that glyph opens help everywhere else in the app
 * (`ScreenHelp`, `InfoButton`, the setup screen's tour), so here it read as
 * "how does this screen work?" rather than "give me this move".
 *
 * @description
 * A header glyph is easy to overlook at the moment it is needed, so once
 * the player has got the current move wrong often enough (`emphasized`)
 * it turns into a white bulb on a filled `primary` disc and pops
 * once (not under Reduce Motion): the way out is pointed to without being
 * looked for. The shape changes along with the colour, so the state reads
 * without telling colours apart. It goes back to the plain glyph when the
 * game moves on. There is no label beside it: the header's title holds the
 * progress, and a pill wide enough for "Show answer" would squeeze it out
 * on a 375pt phone.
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
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      testID={testID}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: pressed ? colors.muted : "transparent" },
      ]}
    >
      <Animated.View
        style={[
          styles.disc,
          emphasized && { backgroundColor: colors.primary },
          { transform: [{ scale }] },
        ]}
      >
        <Ionicons
          name={emphasized ? "bulb" : "bulb-outline"}
          size={emphasized ? 22 : 24}
          color={emphasized ? colors.primaryForeground : colors.foreground}
        />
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
  disc: {
    width: DISC_SIZE,
    height: DISC_SIZE,
    borderRadius: borderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
});
