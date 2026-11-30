import { useRouter } from "expo-router";
import { OnboardingScreen } from "../screens/OnboardingScreen";
import { useOnboardingStatus } from "../hooks/useOnboardingStatus";
import type { OnboardingDestination } from "../features/onboarding/data/script";
import {
  armsSignUpOffer,
  sessionRouteFor,
  tabUnderFirstSession,
} from "../features/onboarding/onboarding-routes";
import { armSignUpOffer } from "../features/onboarding/sign-up-offer";
import {
  hasRoomForNewGame,
  loadSavedGames,
} from "../features/game-history/game-history";

/**
 * Ends the onboarding chat and opens what the player chose. Which tab goes
 * underneath and which screen opens over it, per answer (the endgame or
 * standard AI game, the three trainings, the practice list, the unranked
 * guide), and why, are in `features/onboarding/onboarding-routes.ts`.
 */
export default function Onboarding() {
  const router = useRouter();
  const { setCompleted } = useOnboardingStatus();

  // Await the flag: the tabs layout reads it on mount and would otherwise
  // send the player straight back here.
  const handleComplete = async (destination: OnboardingDestination | null) => {
    // The account offer is armed only for an answer that opens a session
    // (an AI game or a training run). The offer opens when that first
    // session closes back onto practice or the play tab (`useSignUpOffer`);
    // armed for the practice list or the guide, which open none, the flag
    // would linger and the offer would appear out of context the next time
    // home is opened.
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
    router.dismissTo(
      destination?.kind === "practice-list"
        ? { pathname: "/practice", params: { onboarding: "choose" } }
        : tabUnderFirstSession(destination),
    );
    if (destination?.kind === "ai-game") {
      // A replay from settings may find the device's games full; the setup
      // says so and leads to the saved games instead of a game that could
      // not be kept. A first launch has none. Either start falls back alike.
      if (!hasRoomForNewGame(await loadSavedGames().catch(() => []))) {
        router.push("/play/ai-game");
        return;
      }
    }
    const route = sessionRouteFor(destination);
    if (route) router.push(route);
  };

  return <OnboardingScreen onComplete={handleComplete} />;
}
