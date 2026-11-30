import { describe, expect, it } from "vitest";
import { GETTING_STARTED_ENDGAME_FEN } from "@blindfold-chess/features/chess-core/fen";

import type { OnboardingDestination } from "../data/script";
import {
  armsSignUpOffer,
  sessionRouteFor,
  tabUnderFirstSession,
} from "../onboarding-routes";

const cases: {
  name: string;
  destination: OnboardingDestination | null;
  arms: boolean;
  tab: string;
  route: ReturnType<typeof sessionRouteFor>;
}[] = [
  {
    name: "a skip opens nothing over home and arms nothing",
    destination: null,
    arms: false,
    tab: "/",
    route: null,
  },
  {
    name: "the endgame start plays the getting-started position as White over the play tab",
    destination: { kind: "ai-game", start: "endgame" },
    arms: true,
    tab: "/play",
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
    route: "/practice/square-colors/training",
  },
  {
    name: "route planner opens its knight training over practice",
    destination: { kind: "training", practice: "route-planner" },
    arms: true,
    tab: "/practice",
    route: {
      pathname: "/practice/route-planner/training",
      params: { piece: "knight" },
    },
  },
  {
    name: "the practice list is the practice tab with nothing over it, offer unarmed",
    destination: { kind: "practice-list" },
    arms: false,
    tab: "/practice",
    route: null,
  },
  {
    name: "the guide opens the unranked guide over the learn tab, offer unarmed",
    destination: { kind: "guide" },
    arms: false,
    tab: "/learn",
    route: "/dojo/guides/mukyu",
  },
];

describe("onboarding routes", () => {
  it.each(cases)("$name", ({ destination, arms, tab, route }) => {
    expect(armsSignUpOffer(destination)).toBe(arms);
    expect(tabUnderFirstSession(destination)).toBe(tab);
    expect(sessionRouteFor(destination)).toEqual(route);
  });
});
