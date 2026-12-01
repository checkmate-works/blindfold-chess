import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";

import { ONBOARDING_TOUR_PARAM } from "../onboarding-routes";

/**
 * How long after the tab is handed the param its tour comes up. The
 * introduction is still sliding off the root stack at that moment, and a
 * sheet presented while a screen above its own is animating away is
 * attached to a view the OS is in the middle of moving. The pop takes
 * about 350 ms on iOS; the tour waits a little longer than that.
 */
const OPEN_DELAY_MS = 500;

/**
 * Whether a tab's tour (`ScreenTourSheet`) is up, and the ways to open and
 * close it. The introduction opens the tab with `?onboarding=tour`
 * (`tabHrefFor`), and the tour then comes up by itself, once.
 *
 * @description
 * The param is cleared as soon as it is read: a tab screen stays mounted
 * after it is left, so a param left in place would read the same on every
 * later visit and could not be told from a fresh handoff (a replay of the
 * introduction from Help & About).
 *
 * Leaving the tab before the tour has come up cancels it: it would
 * otherwise open over whichever screen the player went to. `open` is for a
 * screen with a "?" of its own (the dojo).
 */
export function useOnboardingTour(): {
  visible: boolean;
  open: () => void;
  close: () => void;
} {
  const router = useRouter();
  const { onboarding } = useLocalSearchParams<{ onboarding?: string }>();
  const [visible, setVisible] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = useCallback(() => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => {
    if (onboarding !== ONBOARDING_TOUR_PARAM) return;
    router.setParams({ onboarding: undefined });
    cancel();
    timer.current = setTimeout(() => {
      timer.current = null;
      setVisible(true);
    }, OPEN_DELAY_MS);
  }, [onboarding, router, cancel]);
  // Not the effect's own cleanup: clearing the param re-runs the effect,
  // and its cleanup would cancel the timer the same run had just set.
  useFocusEffect(useCallback(() => cancel, [cancel]));

  const open = useCallback(() => setVisible(true), []);
  const close = useCallback(() => setVisible(false), []);
  return { visible, open, close };
}
