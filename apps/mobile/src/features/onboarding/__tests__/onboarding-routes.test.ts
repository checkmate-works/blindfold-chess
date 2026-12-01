import { describe, expect, it } from "vitest";

import type { OnboardingDestination } from "../destinations";
import {
  armsSignUpOffer,
  sessionRouteFor,
  tabHrefFor,
  tabUnderFirstSession,
} from "../onboarding-routes";

const cases: {
  name: string;
  destination: OnboardingDestination | null;
  arms: boolean;
  tab: string;
  /** Whether the tab is opened with the mentor's word about it. */
  welcome: boolean;
  route: ReturnType<typeof sessionRouteFor>;
}[] = [
  {
    name: "a skip opens nothing over home and arms nothing",
    destination: null,
    arms: false,
    tab: "/",
    welcome: false,
    route: null,
  },
  {
    name: "coordinate quiz opens its training from White's side over practice",
    destination: { kind: "training", practice: "coordinate-quiz" },
    arms: true,
    tab: "/practice",
    welcome: false,
    route: {
      pathname: "/practice/coordinate-quiz/training",
      params: { orientation: "white" },
    },
  },
  {
    name: "the practice list is the practice tab with its welcome and nothing over it, offer unarmed",
    destination: { kind: "practice-list" },
    arms: false,
    tab: "/practice",
    welcome: true,
    route: null,
  },
];

describe("onboarding routes", () => {
  it.each(cases)("$name", ({ destination, arms, tab, welcome, route }) => {
    expect(armsSignUpOffer(destination)).toBe(arms);
    expect(tabUnderFirstSession(destination)).toBe(tab);
    expect(tabHrefFor(destination)).toEqual(
      welcome ? { pathname: tab, params: { onboarding: "welcome" } } : tab,
    );
    expect(sessionRouteFor(destination)).toEqual(route);
  });
});
