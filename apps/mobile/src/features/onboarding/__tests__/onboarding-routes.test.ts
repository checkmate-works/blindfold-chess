import { describe, expect, it } from "vitest";
import { GETTING_STARTED_ENDGAME_FEN } from "@blindfold-chess/features/chess-core/fen";

import type { OnboardingDestination } from "../data/script";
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
    name: "the endgame start plays the getting-started position as White over the play tab",
    destination: { kind: "ai-game", start: "endgame" },
    arms: true,
    tab: "/play",
    welcome: false,
    route: {
      pathname: "/play/ai-game/session",
      params: {
        playerColor: "white",
        skillLevel: "1",
        startingFen: GETTING_STARTED_ENDGAME_FEN,
      },
    },
  },
  {
    name: "the standard start plays from the opening as White over the play tab",
    destination: { kind: "ai-game", start: "standard" },
    arms: true,
    tab: "/play",
    welcome: false,
    route: {
      pathname: "/play/ai-game/session",
      params: { playerColor: "white", skillLevel: "1" },
    },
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
    name: "square colours opens its training over practice",
    destination: { kind: "training", practice: "square-colors" },
    arms: true,
    tab: "/practice",
    welcome: false,
    route: "/practice/square-colors/training",
  },
  {
    name: "route planner opens its knight training over practice",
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
    name: "the practice list is the practice tab with its welcome and nothing over it, offer unarmed",
    destination: { kind: "practice-list" },
    arms: false,
    tab: "/practice",
    welcome: true,
    route: null,
  },
  {
    name: "the guide is the learn tab with its welcome and nothing over it, offer unarmed",
    destination: { kind: "guide" },
    arms: false,
    tab: "/learn",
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
