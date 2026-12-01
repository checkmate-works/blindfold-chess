import { useContext, useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, StyleSheet, View } from "react-native";
import Svg, { Path, Rect as SvgRect } from "react-native-svg";

import { useTheme } from "../../../theme";
import { HOLE_RADIUS, holeCornerRadius, scrimPath } from "./geometry";
import { SpotContext, useScrimRef, type Spot } from "./SpotlightProvider";

const FADE_MS = 180;
const RING_WIDTH = 2;

/**
 * The help spotlight's scrim: a shade over the whole window with a rounded
 * hole where the open help page's target is, and a ring around the hole.
 * Draws nothing visible until `SpotlightProvider` has placed a hole.
 *
 * @description
 * **Where it is mounted.** Once, in the root layout, right after the root
 * `<Stack>`: under the help sheet and over the screen and its native
 * header. The sheet is the OS's own presentation, which nothing in React
 * Native can draw in front of, so the scrim lives on the screen's side.
 * Inside a screen it could not cover the native header, which would stay
 * bright above the shade. A React Native `Modal` was rejected because the
 * sheet would then have to be presented over it, two presentations deep;
 * `FullWindowOverlay` because its order against the sheet depends on which
 * was added first. Screens in the `(session)` group are a full-screen
 * modal, which on iOS comes in front of anything the root layout draws, so
 * a target on a session screen needs a second scrim in
 * `(session)/_layout.tsx`; none has one yet.
 *
 * **The OS's backdrop stays.** The sheet still dims the screen behind it,
 * and this scrim lies under that: outside the hole the screen is shaded
 * twice, inside only once, by the OS. Keeping the OS's backdrop keeps what
 * it does — touches behind the sheet blocked, a tap outside closing it,
 * VoiceOver and TalkBack held inside the sheet — without rebuilding any of
 * it. Letting touches through on iOS (`presentationBackgroundInteraction`)
 * would make the hole fully bright but leave the screen behind live and
 * readable, so blocking, dismissal and the reading order would all have to
 * be redone by hand. The ring (`colors.spotlightRing`) makes up for the
 * hole still being a little dim. The scrim itself takes no touches and is
 * hidden from screen readers.
 *
 * **How it is drawn.** One `react-native-svg` `Path`, the window's
 * rectangle and the rounded hole together, filled `evenodd`, plus the ring
 * as a `Rect` over the hole. The only animation is the opacity, run by
 * React Native's own `Animated` on the native driver: a fade needs no
 * worklet, and nothing under `src/` uses reanimated directly yet. Should
 * the hole ever glide from one target to the next, that is the point to
 * move to reanimated. An SVG `Mask` was rejected (its ids can collide, and
 * it repaints slowly on Android), and so were ready-made tour libraries:
 * they draw their tooltip in a React Native modal of their own, which
 * cannot be combined with the OS's sheet, and a native dependency would
 * need a new native build.
 *
 * **Fading.** A hole fades in over 180 ms and out the same way; with
 * Reduce Motion on, it appears and goes at once. While fading out it keeps
 * the last hole's shape, so it does not turn into a plain shade on the way.
 */
export function SpotlightScrim() {
  const scrimRef = useScrimRef();
  const spot = useContext(SpotContext);
  const { colors } = useTheme();
  const opacity = useRef(new Animated.Value(0)).current;
  // The last hole shown, drawn while the scrim fades out after it is gone.
  const [lastSpot, setLastSpot] = useState<Spot | null>(spot);
  if (spot !== null && spot !== lastSpot) setLastSpot(spot);

  const visible = spot !== null;
  useEffect(() => {
    let cancelled = false;
    const toValue = visible ? 1 : 0;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((reduce) => {
        if (cancelled) return;
        opacity.stopAnimation();
        if (reduce) {
          opacity.setValue(toValue);
          return;
        }
        Animated.timing(opacity, {
          toValue,
          duration: FADE_MS,
          useNativeDriver: true,
        }).start();
      });
    return () => {
      cancelled = true;
    };
  }, [visible, opacity]);

  if (scrimRef === null) return null;

  const drawn = spot ?? lastSpot;
  const radius = drawn ? holeCornerRadius(drawn.hole, HOLE_RADIUS) : 0;

  return (
    <View
      ref={scrimRef}
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      collapsable={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View style={[StyleSheet.absoluteFill, { opacity }]}>
        {drawn && (
          <Svg width={drawn.window.width} height={drawn.window.height}>
            <Path
              d={scrimPath(drawn.window, drawn.hole, HOLE_RADIUS)}
              fill={colors.spotlightScrim}
              fillRule="evenodd"
            />
            <SvgRect
              x={drawn.hole.x}
              y={drawn.hole.y}
              width={drawn.hole.width}
              height={drawn.hole.height}
              rx={radius}
              ry={radius}
              fill="none"
              stroke={colors.spotlightRing}
              strokeWidth={RING_WIDTH}
            />
          </Svg>
        )}
      </Animated.View>
    </View>
  );
}
