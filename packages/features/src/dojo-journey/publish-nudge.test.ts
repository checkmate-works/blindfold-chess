import { describe, expect, it } from "vitest";

import type { RankSlug } from "../dojo-ranks/ranks";
import type { GuestPromotionQualification } from "./guest-promotion";
import { bestGameToPublish, publishPromotionTarget } from "./publish-nudge";

const game = (id: string, meets: GuestPromotionQualification | null) => ({
  id,
  meets,
});
const best = (...games: ReturnType<typeof game>[]) =>
  bestGameToPublish(games, ({ meets }) => meets);

describe("bestGameToPublish", () => {
  it("prefers a 1dan game to a 1kyu game played more recently", () => {
    expect(best(game("kyu", "1kyu"), game("dan", "1dan"))).toEqual({
      gameId: "dan",
      qualification: "1dan",
    });
  });

  it("takes the most recently played among games of the same grade", () => {
    expect(
      best(game("none", null), game("newer", "1kyu"), game("older", "1kyu")),
    ).toEqual({ gameId: "newer", qualification: "1kyu" });
  });

  it("is null when no game would count", () => {
    expect(best()).toBeNull();
    expect(best(game("none", null))).toBeNull();
  });
});

describe("publishPromotionTarget", () => {
  it.each<
    [
      GuestPromotionQualification,
      RankSlug[],
      GuestPromotionQualification | null,
    ]
  >([
    ["1dan", [], "1dan"],
    ["1dan", ["1kyu"], "1dan"],
    ["1dan", ["1dan"], "1kyu"],
    ["1dan", ["1kyu", "1dan"], null],
    ["1kyu", [], "1kyu"],
    ["1kyu", ["1dan"], "1kyu"],
    ["1kyu", ["1kyu"], null],
  ])("a %s game for a holder of %j grants %s", (meets, held, target) => {
    expect(publishPromotionTarget(meets, (rank) => held.includes(rank))).toBe(
      target,
    );
  });
});
