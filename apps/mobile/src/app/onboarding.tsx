import { useRouter } from "expo-router";
import { OnboardingScreen } from "../screens/OnboardingScreen";
import { useOnboardingStatus } from "../hooks/useOnboardingStatus";
import type { OnboardingDestination } from "../features/onboarding/destinations";
import {
  sessionRouteFor,
  tabHrefFor,
} from "../features/onboarding/onboarding-routes";

/** Persist completion before opening the selected destination. */
export default function Onboarding() {
  const router = useRouter();
  const { setCompleted } = useOnboardingStatus();

  // Await the flag: the tabs layout reads it on mount and would otherwise
  // send the player straight back here.
  //
  // `null` is a skip. Every other way out names a destination, and the tab
  // or setup it opens comes up with its own tour (`onboarding-routes.ts`).
  const handleComplete = async (destination: OnboardingDestination | null) => {
    await setCompleted();
    if (!destination && router.canGoBack()) {
      // Skipping a replay (opened from settings) goes back to where it was
      // opened; with no first session to start, no tab need be below.
      router.back();
      return;
    }
    // The tab the setup belongs to goes underneath it, so its back button
    // lands where that setup is listed. `dismissTo` also covers a replay
    // from settings, where the tabs are already below.
    router.dismissTo(tabHrefFor(destination));
    const route = sessionRouteFor(destination);
    if (route) router.push(route);
  };

  return <OnboardingScreen onComplete={handleComplete} />;
}
