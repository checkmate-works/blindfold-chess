import { useEffect, useState } from "react";
import { useRouter } from "expo-router";

import { useAuth } from "../auth/use-auth";
import {
  accountRouteFor,
  homeHrefFor,
} from "../features/onboarding/onboarding-routes";
import type { OnboardingExit } from "../features/onboarding/slides";
import { useOnboardingStatus } from "../hooks/useOnboardingStatus";
import { OnboardingScreen } from "../screens/OnboardingScreen";

/**
 * How long the introduction waits for the session to be read before it
 * goes ahead without the answer (ms).
 */
const SESSION_WAIT_MS = 1000;

/**
 * Whether the wait for the session is over. The read is the device's own
 * and normally answers within a frame or two, but one that fails never
 * answers at all (the session store throwing leaves `useAuth` on
 * `loading`), and the introduction would then stay blank for good.
 */
function useSessionWaitOver(): boolean {
  const [over, setOver] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setOver(true), SESSION_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return over;
}

/**
 * The introduction (`/onboarding`).
 *
 * @description
 * It opens two ways. On a first launch the tabs layout redirects here and
 * this is the stack's only screen. Replayed from Help & About, it is pushed
 * over the tabs.
 *
 * Nothing is drawn until the session has been read: whether the viewer is a
 * guest decides the slides (the account slide, the sign-in link), and the
 * screen fixes them when it mounts. The read is the device's own, so the
 * wait is a frame or two. A read that has not answered within
 * `SESSION_WAIT_MS` is taken as a guest's, the usual case for someone
 * seeing the introduction.
 *
 * @flow
 * Every way out records that the introduction was seen first, then:
 * - `skip`: back to where a replay was opened; on a first launch, home
 * - `home`: home, with its tour
 * - `sign-up`, `sign-in`: home, with the account modal's screen over it
 */
export default function Onboarding() {
  const router = useRouter();
  const { status } = useAuth();
  const { setCompleted } = useOnboardingStatus();
  const waitOver = useSessionWaitOver();

  // Await the flag: the tabs layout reads it on mount and would otherwise
  // send the player straight back here.
  const handleExit = async (exit: OnboardingExit) => {
    await setCompleted();
    if (exit === "skip" && router.canGoBack()) {
      router.back();
      return;
    }
    // Back down to the tabs when they are below (a replay); otherwise this
    // screen is replaced by them (`dismissTo` replaces when the target is
    // not in the history).
    router.dismissTo(homeHrefFor(exit));
    const route = accountRouteFor(exit);
    if (route) router.push(route);
  };

  if (status === "loading" && !waitOver) return null;
  return (
    <OnboardingScreen
      guest={status === "signedOut" || status === "loading"}
      onExit={handleExit}
    />
  );
}
