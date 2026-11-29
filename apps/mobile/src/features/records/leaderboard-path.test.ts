import { describe, expect, it } from "vitest";

import { leaderboardPath } from "./leaderboard-path";

describe("leaderboardPath", () => {
  it("builds the web's score leaderboard path from the module's slug", () => {
    expect(leaderboardPath("weekly", "square_colors", "white")).toBe(
      "/leaderboard/score/weekly/square-colors/white",
    );
  });

  it("keeps the period and the key as given", () => {
    expect(leaderboardPath("all-time", "legal_moves", "knight")).toBe(
      "/leaderboard/score/all-time/legal-moves/knight",
    );
  });

  it("opens the page that holds the player's rank", () => {
    expect(leaderboardPath("weekly", "square_colors", "white", 60)).toBe(
      "/leaderboard/score/weekly/square-colors/white?page=3",
    );
    expect(leaderboardPath("weekly", "square_colors", "white", 21)).toBe(
      "/leaderboard/score/weekly/square-colors/white?page=2",
    );
  });

  it("adds no page for a rank on the first page", () => {
    expect(leaderboardPath("monthly", "legal_moves", "king", 20)).toBe(
      "/leaderboard/score/monthly/legal-moves/king",
    );
  });

  it("has no path for a module the registry does not know", () => {
    expect(leaderboardPath("monthly", "no_such_module", "white")).toBe(
      undefined,
    );
  });
});
