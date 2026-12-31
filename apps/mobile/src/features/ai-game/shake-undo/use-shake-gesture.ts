/**
 * Shake to take back (シェイクで待った): the shake gesture.
 *
 * Shakes are found by reading the accelerometer of `expo-sensors` and
 * judging its samples in JavaScript (`stepShake`), the same code on iOS and
 * Android. Android has no system "shake to undo"; its sensor documentation
 * only says a shake can be inferred from acceleration, so the accelerometer
 * is the only way there. Judging iOS the same way makes a shake feel the
 * same on both platforms and keeps the rule a pure function that unit tests
 * cover. Options not taken:
 *
 * - iOS's `motionEnded` shake event: it needs a native module, judges
 *   differently from Android, cannot be unit tested, and one developer
 *   forum report says shake events stopped arriving in the iOS 27.0 beta
 *   (with no answer from Apple).
 * - `react-native-shake`: a third-party dependency with no reason to have it.
 *
 * Permissions: the raw accelerometer (CMMotionManager) needs no permission
 * on iOS, so the `expo-sensors` config plugin is set to
 * `motionPermission: false` in `app.json` and the app carries no
 * `NSMotionUsageDescription`, which App Review would ask the purpose of.
 * Expo's documentation does not say so outright; it is checked on a real
 * device. For the same reason `Accelerometer.requestPermissionsAsync()` is
 * never called.
 *
 * On Android the app does need HIGH_SAMPLING_RATE_SENSORS
 * (`android.permissions` in `app.json`), though 20 samples a second is far
 * below the 200 Hz that Android itself asks it for. From Android 12 on,
 * `expo-sensors` ignores the update interval without it and registers at
 * `SENSOR_DELAY_NORMAL`, about one sample every 200 ms: at most three in the
 * detector's half second, which wants four, so no shake is detected.
 * With it the sensor runs at its fastest and `expo-sensors` drops samples
 * down to the interval asked for. It is granted at install without asking the
 * player. Loosening the detector to three samples was not taken: 200 ms apart
 * they miss most of the swings, and iOS would be judged by the looser rule.
 *
 * `expo-sensors` also adds ACTIVITY_RECOGNITION to the app's manifest,
 * whichever of its sensors the app reads. Only its pedometer and
 * `DeviceMotion` use that permission, so `android.blockedPermissions` in
 * `app.json` takes it out again: a store listing should not say that the app
 * recognises physical activity. Reading one of those two needs it back.
 *
 * Trying it: in a development build the same shake also opens React
 * Native's developer menu. Android hands a sensor's samples to every
 * listener at the fastest rate anyone asked for, so another reader can hide
 * a missing HIGH_SAMPLING_RATE_SENSORS: the detector behind that menu reads
 * every 67 ms, and so does the system's screen rotation on a device that
 * works it out from the accelerometer, the emulator among them. Check the
 * gesture in a release build, with `adb shell dumpsys sensorservice` showing
 * the rate selected for the accelerometer. The iOS Simulator produces no acceleration (its
 * Shake command sends the system shake event, not accelerometer samples),
 * so the gesture works only on a real device.
 */
import { Accelerometer } from "expo-sensors";
import { useEffect, useRef, useState } from "react";
import { AppState } from "react-native";

import {
  INITIAL_SHAKE_STATE,
  type ShakeState,
  stepShake,
} from "./shake-detector";

/**
 * How often the accelerometer reports, in milliseconds. The shake rule
 * counts samples over half a second, so it needs about ten of them there.
 */
export const SHAKE_SAMPLE_INTERVAL_MS = 50;

export type UseShakeGestureOptions = {
  /** Subscribes to the accelerometer only while true. */
  enabled: boolean;
  /** Called once per shake. The latest function is used; it need not be stable. */
  onShake: () => void;
};

/**
 * Calls `onShake` when the device is shaken.
 *
 * The accelerometer is read only while `enabled` is true and the app is in
 * the foreground (`AppState` is `active`), and the subscription is removed
 * when either stops being so or the component unmounts: sensor updates cost
 * battery, and a shake in the background must not act on a game no one
 * sees. Each new subscription starts the detector afresh, so samples from
 * before a pause never join those after it. Where there is no accelerometer
 * (the web, devices without one) `isAvailableAsync` says so, or fails, and
 * nothing is subscribed.
 */
export function useShakeGesture({
  enabled,
  onShake,
}: UseShakeGestureOptions): void {
  const onShakeRef = useRef(onShake);
  useEffect(() => {
    onShakeRef.current = onShake;
  });

  const [appActive, setAppActive] = useState(
    () => AppState.currentState === "active",
  );
  useEffect(() => {
    const subscription = AppState.addEventListener("change", (status) => {
      setAppActive(status === "active");
    });
    return () => subscription.remove();
  }, []);

  const shakeStateRef = useRef<ShakeState>(INITIAL_SHAKE_STATE);
  const listening = enabled && appActive;

  useEffect(() => {
    if (!listening) return;
    let cancelled = false;
    let subscription: { remove: () => void } | null = null;

    Accelerometer.isAvailableAsync().then(
      (available) => {
        if (cancelled || !available) return;
        shakeStateRef.current = INITIAL_SHAKE_STATE;
        Accelerometer.setUpdateInterval(SHAKE_SAMPLE_INTERVAL_MS);
        subscription = Accelerometer.addListener(({ x, y, z }) => {
          const step = stepShake(shakeStateRef.current, {
            x,
            y,
            z,
            atMs: Date.now(),
          });
          shakeStateRef.current = step.state;
          if (step.shaken) onShakeRef.current();
        });
      },
      // No accelerometer to read: the gesture is simply absent, and the
      // take-back stays in the game's menu.
      () => undefined,
    );

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [listening]);
}
