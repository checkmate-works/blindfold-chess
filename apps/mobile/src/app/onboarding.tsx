import { useRouter } from "expo-router";
import { OnboardingScreen } from "../screens/OnboardingScreen";
import { useOnboardingStatus } from "../hooks/useOnboardingStatus";
import type { OnboardingDestination } from "../features/onboarding/destinations";
import {
  armsSignUpOffer,
  sessionRouteFor,
  tabHrefFor,
} from "../features/onboarding/onboarding-routes";
import { armSignUpOffer } from "../features/onboarding/sign-up-offer";
/** Persist completion before opening the selected practice destination. */
export default function Onboarding() {
  const router = useRouter();
  const { setCompleted } = useOnboardingStatus();

  // Await the flag: the tabs layout reads it on mount and would otherwise
  // send the player straight back here.
  const handleComplete = async (destination: OnboardingDestination | null) => {
    if (armsSignUpOffer(destination)) await armSignUpOffer();
    await setCompleted();
    if (!destination && router.canGoBack()) {
      // Skipping a replay (opened from settings) goes back to where it was
      // opened; with no first session to start, no tab need be below.
      router.back();
      return;
    }
    // The tab the first session closes onto goes underneath it, so the ×
    // lands where that session lives rather than on a setup screen, and the
    // account offer opens there (`useSignUpOffer`). `dismissTo` also covers
    // a replay from settings, where the tabs are already below.
    router.dismissTo(tabHrefFor(destination));
    const route = sessionRouteFor(destination);
    if (route) router.push(route);
  };

  return <OnboardingScreen onComplete={handleComplete} />;
}
