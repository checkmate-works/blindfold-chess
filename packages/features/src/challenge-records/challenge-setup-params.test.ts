import { describe, expect, it } from "vitest";

import { challengeSetupParams } from "./challenge-setup-params";

describe("challengeSetupParams", () => {
  it("opens coordinate quiz on the board's orientation", () => {
    expect(challengeSetupParams("coordinate_quiz", "black")).toEqual({
      orientation: "black",
    });
  });

  it("opens legal moves and route planner on the board's piece", () => {
    expect(challengeSetupParams("legal_moves", "knight")).toEqual({
      piece: "knight",
    });
    expect(challengeSetupParams("route_planner", "bishop")).toEqual({
      piece: "bishop",
    });
  });

  it("passes nothing for a module with a single board", () => {
    expect(challengeSetupParams("square_colors", "default")).toEqual({});
    expect(challengeSetupParams("diagonal_quiz", "default")).toEqual({});
    expect(challengeSetupParams("board_symmetry", "default")).toEqual({});
  });
});
