import type { Href } from "expo-router";

import { SETUP_TOUR_PARAM } from "../../navigation/setup-help";
import type { OnboardingDestination } from "./destinations";

/** `?onboarding=tour` on a tab: open the tab's tour (`useOnboardingTour`). */
export const ONBOARDING_TOUR_PARAM = "tour";

/**
 * The tab left underneath when the introduction ends: the one a screen
 * opened over it belongs to, so its back button lands where that screen
 * lives. A skip (`null`) is home, like "Get started" and "Finish".
 */
export function tabUnderFirstSession(
  destination: OnboardingDestination | null,
) {
  switch (destination?.kind) {
    case "ai-game":
      return "/play";
    case "practice-setup":
      return "/practice";
    case "dojo":
      return "/dojo";
    default:
      return "/";
  }
}

/**
 * That tab's href. Where the tab is itself the destination (home, the
 * dojo) it carries the param that opens its tour, so the introduction
 * carries on over the screen instead of stopping at it. A skip asked for no
 * explanation, so home then opens without one.
 */
export function tabHrefFor(destination: OnboardingDestination | null): Href {
  const pathname = tabUnderFirstSession(destination);
  return destination?.kind === "home" || destination?.kind === "dojo"
    ? { pathname, params: { onboarding: ONBOARDING_TOUR_PARAM } }
    : pathname;
}

/**
 * The screen pushed over that tab, if any. Both are setup screens rather
 * than a run: starting a run the moment the introduction closed gave the
 * player no say in how it is played (the AI's level and the board's
 * visibility, or challenge against untimed training), and the setup shows
 * how the practice is played before it starts. A practice's setup opens
 * with its help sheet up, on the pages that walk through the screen.
 */
export function sessionRouteFor(
  destination: OnboardingDestination | null,
): Href | null {
  if (destination?.kind === "ai-game") return "/play/ai-game";
  if (destination?.kind !== "practice-setup") return null;
  return destination.practice === "square-colors"
    ? { pathname: "/practice/square-colors", params: SETUP_TOUR_PARAM }
    : {
        pathname: "/practice/route-planner",
        params: { piece: "knight", ...SETUP_TOUR_PARAM },
      };
}
