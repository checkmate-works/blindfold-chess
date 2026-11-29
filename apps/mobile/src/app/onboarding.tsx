import { useRouter } from "expo-router";
import { OnboardingScreen } from "../screens/OnboardingScreen";
import { useOnboardingStatus } from "../hooks/useOnboardingStatus";
import type { OnboardingDestination } from "../features/onboarding/data/script";
import { armSignUpOffer } from "../features/onboarding/sign-up-offer";
import {
  hasRoomForNewGame,
  loadSavedGames,
} from "../features/game-history/game-history";

/**
 * The AI's weakest setting: the first game is for getting used to playing
 * without the board, not for losing.
 */
const FIRST_GAME_SKILL_LEVEL = "1";

/**
 * The tab the first session is opened over.
 *
 * An AI game closes onto the play tab: its row is there, marked in
 * progress, and the play tab draws the "Game saved" snackbar with Resume
 * that every other closed game gets. Over home, which draws no snackbar,
 * the closed game would be out of sight and its notice would wait out the
 * claim window, so a tap on the play tab straight after would show "Game
 * saved" there, seemingly about nothing just done.
 *
 * Training (and skipping) stays on home: closing a training run has no
 * screen of its own to land on, and home is the app's entry.
 */
function tabUnderFirstSession(
  destination: OnboardingDestination | null,
): "/" | "/play" {
  return destination === "ai-game" ? "/play" : "/";
}

export default function Onboarding() {
  const router = useRouter();
  const { setCompleted } = useOnboardingStatus();

  // Await the flag: the tabs layout reads it on mount and would otherwise
  // send the player straight back here.
  const handleComplete = async (destination: OnboardingDestination | null) => {
    if (destination) await armSignUpOffer();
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
    router.dismissTo(tabUnderFirstSession(destination));
    if (destination === "ai-game") {
      // A replay from settings may find the device's games full; the setup
      // says so and leads to the saved games instead of a game that could
      // not be kept. A first launch has none.
      if (!hasRoomForNewGame(await loadSavedGames().catch(() => []))) {
        router.push("/play/ai-game");
        return;
      }
      router.push({
        pathname: "/play/ai-game/session",
        params: { playerColor: "white", skillLevel: FIRST_GAME_SKILL_LEVEL },
      });
    } else if (destination === "practice") {
      // Training, not the timed challenge: no clock and no mistake limit.
      router.push({
        pathname: "/practice/coordinate-quiz/training",
        params: { orientation: "white" },
      });
    }
  };

  return <OnboardingScreen onComplete={handleComplete} />;
}
