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
  /** Whether the tab is opened with its tour. */
  tour: boolean;
  route: ReturnType<typeof sessionRouteFor>;
}[] = [
  {
    name: "a skip opens home with no tour and nothing over it",
    destination: null,
    tab: "/",
    tour: false,
    route: null,
  },
  {
    name: "starting right away or finishing opens home with its tour",
    destination: { kind: "home" },
    tab: "/",
    tour: true,
    route: null,
  },
  {
    name: "square colours opens its setup over practice, on the setup's tour",
    destination: { kind: "practice-setup", practice: "square-colors" },
    tab: "/practice",
    tour: false,
    route: { pathname: "/practice/square-colors", params: { help: "tour" } },
  },
  {
    name: "route planner opens its setup on the knight over practice, on the setup's tour",
    destination: { kind: "practice-setup", practice: "route-planner" },
    tab: "/practice",
    tour: false,
    route: {
      pathname: "/practice/route-planner",
      params: { piece: "knight", help: "tour" },
    },
  },
  {
    name: "AI play opens the game setup over play",
    destination: { kind: "ai-game" },
    tab: "/play",
    tour: false,
    route: "/play/ai-game",
  },
  {
    name: "the dojo is the dojo tab with its tour and nothing over it",
    destination: { kind: "dojo" },
    tab: "/dojo",
    tour: true,
    route: null,
  },
];

describe("onboarding routes", () => {
  it.each(cases)("$name", ({ destination, tab, tour, route }) => {
    expect(tabUnderFirstSession(destination)).toBe(tab);
    expect(tabHrefFor(destination)).toEqual(
      tour ? { pathname: tab, params: { onboarding: "tour" } } : tab,
    );
    expect(sessionRouteFor(destination)).toEqual(route);
  });
});
