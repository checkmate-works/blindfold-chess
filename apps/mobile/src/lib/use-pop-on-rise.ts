import { useEffect, useRef } from "react";
import { AccessibilityInfo, Animated } from "react-native";

const POP_MS = 140;

/**
 * A scale that pops once, growing to `peak` and settling back to 1, when
 * `on` turns true. A component that starts with `on` true does not pop, nor
 * does turning it off, and Reduce Motion skips it.
 *
 * @param peak - How far it grows. Read when the pop starts.
 */
export function usePopOnRise(on: boolean, peak: number): Animated.Value {
  const scale = useRef(new Animated.Value(1)).current;
  const wasOn = useRef(on);

  useEffect(() => {
    const turnedOn = on && !wasOn.current;
    wasOn.current = on;
    if (!turnedOn) return;
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (reduce || cancelled) return;
      Animated.sequence([
        Animated.timing(scale, {
          toValue: peak,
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
  }, [on, peak, scale]);

  return scale;
}
