import { describe, expect, it } from "vitest";

import type { OnboardingDestination } from "../destinations";
import {
  sessionRouteFor,
  tabHrefFor,
  tabUnderFirstSession,
} from "../onboarding-routes";

const cases: {
  name: string;
  destination: OnboardingDestination | null;
  tab: string;
  /** Whether the tab is opened with its introduction. */
  welcome: boolean;
  route: ReturnType<typeof sessionRouteFor>;
}[] = [
  {
    name: "a skip opens nothing over home",
    destination: null,
    tab: "/",
    welcome: false,
    route: null,
  },
  {
    name: "square colours opens its setup over practice",
    destination: { kind: "practice-setup", practice: "square-colors" },
    tab: "/practice",
    welcome: false,
    route: "/practice/square-colors",
  },
  {
    name: "route planner opens its setup on the knight over practice",
    destination: { kind: "practice-setup", practice: "route-planner" },
    tab: "/practice",
    welcome: false,
    route: { pathname: "/practice/route-planner", params: { piece: "knight" } },
  },
  {
    name: "AI play opens the game setup over play",
    destination: { kind: "ai-game" },
    tab: "/play",
    welcome: false,
    route: "/play/ai-game",
  },
  {
    name: "the practice list is the practice tab with its welcome and nothing over it",
    destination: { kind: "practice-list" },
    tab: "/practice",
    welcome: true,
    route: null,
  },
  {
    name: "the dojo is the dojo tab with nothing over it",
    destination: { kind: "dojo" },
    tab: "/dojo",
    welcome: false,
    route: null,
  },
];

describe("onboarding routes", () => {
  it.each(cases)("$name", ({ destination, tab, welcome, route }) => {
    expect(tabUnderFirstSession(destination)).toBe(tab);
    expect(tabHrefFor(destination)).toEqual(
      welcome ? { pathname: tab, params: { onboarding: "welcome" } } : tab,
    );
    expect(sessionRouteFor(destination)).toEqual(route);
  });
});
