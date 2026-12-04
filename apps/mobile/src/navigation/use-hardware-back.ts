import { useEffect, useRef } from "react";
import { BackHandler } from "react-native";

/**
 * Hands Android's back button (and its back gesture) to `onBack` while
 * `active`, instead of letting the navigator pop the screen.
 *
 * @description
 * iOS has no counterpart: a screen there is left only through what the
 * screen itself draws, so a handler on the × covers every way out. On
 * Android the system's back pops the top route without asking any button,
 * and a native stack's `gestureEnabled: false` does not stop it. A screen
 * whose × asks before leaving therefore has to take the back press too, or
 * one press throws away what the × would have asked about.
 *
 * Handlers registered later run first, so this one comes before
 * expo-router's own, which is what pops the route. It never fires on iOS.
 *
 * @param onBack - Runs in place of the pop. Read through a ref, so a new
 *   function per render does not re-register the listener.
 * @param active - Take the press. While false the press is left to the
 *   navigator.
 */
export function useHardwareBack(onBack: () => void, active: boolean): void {
  const onBackRef = useRef(onBack);
  useEffect(() => {
    onBackRef.current = onBack;
  }, [onBack]);

  useEffect(() => {
    if (!active) return;
    const subscription = BackHandler.addEventListener(
      "hardwareBackPress",
      () => {
        onBackRef.current();
        return true;
      },
    );
    return () => subscription.remove();
  }, [active]);
}
