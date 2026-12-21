import { describe, expect, it } from "vitest";

import { leaderboardBoardTitle } from "./board-title";

describe("leaderboardBoardTitle", () => {
  it("puts the setting after the practice's name with a middle dot", () => {
    expect(leaderboardBoardTitle("Legal Moves", "Knight")).toBe(
      "Legal Moves · Knight",
    );
  });

  it("names a single-board module by the practice alone", () => {
    expect(leaderboardBoardTitle("Square Colors", null)).toBe("Square Colors");
  });
});
