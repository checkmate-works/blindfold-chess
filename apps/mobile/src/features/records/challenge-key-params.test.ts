import { describe, expect, it } from "vitest";

import { challengeKeyParams } from "./challenge-key-params";

describe("challengeKeyParams", () => {
  it("passes coordinate quiz's orientation", () => {
    expect(challengeKeyParams("coordinate_quiz", "white")).toEqual({
      orientation: "white",
    });
    expect(challengeKeyParams("coordinate_quiz", "random")).toEqual({
      orientation: "random",
    });
  });

  it("passes legal moves' piece", () => {
    expect(challengeKeyParams("legal_moves", "knight")).toEqual({
      piece: "knight",
    });
    expect(challengeKeyParams("legal_moves", "random")).toEqual({
      piece: "random",
    });
  });

  it("passes nothing for a menu without a key filter", () => {
    expect(challengeKeyParams("square_colors", null)).toEqual({});
    expect(challengeKeyParams("route_planner", "knight")).toEqual({});
  });

  it("passes nothing for a key the setup would reject", () => {
    expect(challengeKeyParams("coordinate_quiz", "knight")).toEqual({});
    expect(challengeKeyParams("legal_moves", "white")).toEqual({});
    expect(challengeKeyParams(null, "white")).toEqual({});
  });
});
