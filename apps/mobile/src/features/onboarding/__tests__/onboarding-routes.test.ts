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
  /** Whether the tab is opened with its introduction. */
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
    name: "square colours opens untimed training over practice",
    destination: { kind: "training", practice: "square-colors" },
    arms: true,
    tab: "/practice",
    welcome: false,
    route: "/practice/square-colors/training",
  },
  {
    name: "route planner opens knight training over practice",
    destination: { kind: "training", practice: "route-planner" },
    arms: true,
    tab: "/practice",
    welcome: false,
    route: {
      pathname: "/practice/route-planner/training",
      params: { piece: "knight" },
    },
  },
  {
    name: "AI setup opens over play without arming a premature account offer",
    destination: { kind: "ai-game" },
    arms: false,
    tab: "/play",
    welcome: false,
    route: "/play/ai-game",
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
