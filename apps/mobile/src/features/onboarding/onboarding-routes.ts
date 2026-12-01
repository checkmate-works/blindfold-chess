import type { Href } from "expo-router";
import type { OnboardingDestination } from "./destinations";

export const ONBOARDING_WELCOME_PARAM = "welcome";

export function tabUnderFirstSession(
  destination: OnboardingDestination | null,
) {
  return destination?.kind === "ai-game"
    ? "/play"
    : destination
      ? "/practice"
      : "/";
}

export function tabHrefFor(destination: OnboardingDestination | null): Href {
  return destination?.kind === "practice-list"
    ? {
        pathname: "/practice",
        params: { onboarding: ONBOARDING_WELCOME_PARAM },
      }
    : tabUnderFirstSession(destination);
}

/** Let the player choose AI difficulty and visibility before starting a game. */
export function sessionRouteFor(
  destination: OnboardingDestination | null,
): Href | null {
  if (destination?.kind === "ai-game") return "/play/ai-game";
  if (destination?.kind !== "training") return null;
  return destination.practice === "square-colors"
    ? "/practice/square-colors/training"
    : {
        pathname: "/practice/route-planner/training",
        params: { piece: "knight" },
      };
}

/** Only a direct training start arms the offer; browsing/setup may be cancelled. */
export function armsSignUpOffer(
  destination: OnboardingDestination | null,
): boolean {
  return destination?.kind === "training";
}
