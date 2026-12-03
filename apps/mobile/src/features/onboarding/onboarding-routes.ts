import type { Href } from "expo-router";

import type { OnboardingExit } from "./slides";

/** `?onboarding=tour` on a tab: open the tab's tour (`useOnboardingTour`). */
export const ONBOARDING_TOUR_PARAM = "tour";

/**
 * The home tab as the introduction leaves it underneath. Read to the end
 * (`home`), it carries the param that opens home's tour, so the explanation
 * carries on over the screen instead of stopping at it. A skip asked for no
 * explanation, and an account screen is about to cover home, so those open
 * it plain: a tour raised under the account modal would be waiting, stale,
 * when the modal closes.
 */
export function homeHrefFor(exit: OnboardingExit): Href {
  return exit === "home"
    ? { pathname: "/", params: { onboarding: ONBOARDING_TOUR_PARAM } }
    : "/";
}

/**
 * The account screen pushed over home, if the exit asked for one. Both open
 * the `(account)` modal, which closes back onto home whether the player
 * finishes or gives up.
 */
export function accountRouteFor(exit: OnboardingExit): Href | null {
  if (exit === "sign-up") return "/sign-up";
  if (exit === "sign-in") return "/sign-in";
  return null;
}
