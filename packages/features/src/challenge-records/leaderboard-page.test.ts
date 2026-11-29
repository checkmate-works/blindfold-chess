import { describe, expect, it } from "vitest";

import {
  LEADERBOARD_PAGE_SIZE,
  leaderboardPageOfRank,
} from "./leaderboard-page";

describe("leaderboardPageOfRank", () => {
  it("puts the first page's ranks on page 1", () => {
    expect(leaderboardPageOfRank(1)).toBe(1);
    expect(leaderboardPageOfRank(LEADERBOARD_PAGE_SIZE)).toBe(1);
  });

  it("starts the next page right after a full page", () => {
    expect(leaderboardPageOfRank(LEADERBOARD_PAGE_SIZE + 1)).toBe(2);
  });

  it("finds a deep rank's page", () => {
    expect(leaderboardPageOfRank(60)).toBe(3);
    expect(leaderboardPageOfRank(61)).toBe(4);
  });

  it("never returns a page before the first", () => {
    expect(leaderboardPageOfRank(0)).toBe(1);
  });
});
