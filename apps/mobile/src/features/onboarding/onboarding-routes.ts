import type { Href } from "expo-router";
import type { OnboardingDestination } from "./destinations";

export const ONBOARDING_WELCOME_PARAM = "welcome";

/**
 * The tab left underneath when the introduction ends: the one a screen
 * opened over it belongs to, so its back button lands where that screen
 * lives.
 */
export function tabUnderFirstSession(
  destination: OnboardingDestination | null,
) {
  switch (destination?.kind) {
    case "ai-game":
      return "/play";
    case "practice-setup":
    case "practice-list":
      return "/practice";
    case "dojo":
      return "/dojo";
    default:
      return "/";
  }
}

export function tabHrefFor(destination: OnboardingDestination | null): Href {
  return destination?.kind === "practice-list"
    ? {
        pathname: "/practice",
        params: { onboarding: ONBOARDING_WELCOME_PARAM },
      }
    : tabUnderFirstSession(destination);
}

/**
 * The screen pushed over that tab, if any. Both are setup screens rather
 * than a run: starting a run the moment the introduction closed gave the
 * player no say in how it is played (the AI's level and the board's
 * visibility, or challenge against untimed training), and the setup shows
 * how the practice is played before it starts.
 */
export function sessionRouteFor(
  destination: OnboardingDestination | null,
): Href | null {
  if (destination?.kind === "ai-game") return "/play/ai-game";
  if (destination?.kind !== "practice-setup") return null;
  return destination.practice === "square-colors"
    ? "/practice/square-colors"
    : { pathname: "/practice/route-planner", params: { piece: "knight" } };
}
