import type { Href } from "expo-router";
import type { OnboardingDestination } from "./destinations";

export const ONBOARDING_WELCOME_PARAM = "welcome";

export function tabUnderFirstSession(
  destination: OnboardingDestination | null,
) {
  return destination ? "/practice" : "/";
}

export function tabHrefFor(destination: OnboardingDestination | null): Href {
  return destination?.kind === "practice-list"
    ? {
        pathname: "/practice",
        params: { onboarding: ONBOARDING_WELCOME_PARAM },
      }
    : tabUnderFirstSession(destination);
}

/** The first exercise is untimed and returns to the practice catalogue. */
export function sessionRouteFor(
  destination: OnboardingDestination | null,
): Href | null {
  return destination?.kind === "training"
    ? {
        pathname: "/practice/coordinate-quiz/training",
        params: { orientation: "white" },
      }
    : null;
}

/** Browsing and skipping must not leave a pending account offer. */
export function armsSignUpOffer(
  destination: OnboardingDestination | null,
): boolean {
  return destination?.kind === "training";
}
