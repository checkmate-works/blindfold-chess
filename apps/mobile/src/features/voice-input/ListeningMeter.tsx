import { useEffect, useRef } from "react";
import { Animated, StyleSheet, View } from "react-native";

/** Calls `listener` with each input level, 0 (silence) to 1. */
export type VolumeSubscription = (
  listener: (level: number) => void,
) => () => void;

const BAR_WIDTH = 4;
const BAR_HEIGHT = 28;
const BAR_GAP = 3;
/** A bar at rest is a dot as tall as it is wide. */
const REST_SCALE = BAR_WIDTH / BAR_HEIGHT;
/** How far each bar follows the level: the middle one all the way. */
const BAR_REACH = [0.45, 0.75, 1, 0.75, 0.45] as const;
/** A little longer than the recognizer's 100 ms between levels. */
const FOLLOW_MS = 120;

type Props = {
  subscribe: VolumeSubscription;
  color: string;
};

/**
 * The microphone's input level while it listens (聞き取り中の音量表示): a
 * row of five dots that grow into bars with the player's voice.
 *
 * @description
 * It moves with the sound the recognizer is given, not on a timer. A loop
 * that pulses whatever happens says only that the app is in its listening
 * state, which the red mark already says; bars that answer the voice also
 * say that the voice is reaching the recognizer, and their staying dots
 * says that it is not (a covered microphone, a headset that took the
 * input).
 *
 * The level arrives ten times a second from outside React (`subscribe`)
 * and drives a native-driver `scaleY`, so a spoken move re-renders
 * nothing. The caller draws something still instead under Reduce Motion.
 */
export function ListeningMeter({ subscribe, color }: Props) {
  const level = useRef(new Animated.Value(0)).current;
  useEffect(
    () =>
      subscribe((next) => {
        Animated.timing(level, {
          toValue: next,
          duration: FOLLOW_MS,
          useNativeDriver: true,
        }).start();
      }),
    [subscribe, level],
  );

  return (
    <View style={styles.row} testID="listening-meter">
      {BAR_REACH.map((reach, i) => (
        <Animated.View
          key={i}
          style={[
            styles.bar,
            {
              backgroundColor: color,
              transform: [
                {
                  scaleY: level.interpolate({
                    inputRange: [0, 1],
                    outputRange: [
                      REST_SCALE,
                      REST_SCALE + (1 - REST_SCALE) * reach,
                    ],
                  }),
                },
              ],
            },
          ]}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: BAR_GAP,
  },
  bar: {
    width: BAR_WIDTH,
    height: BAR_HEIGHT,
    borderRadius: BAR_WIDTH / 2,
  },
});
