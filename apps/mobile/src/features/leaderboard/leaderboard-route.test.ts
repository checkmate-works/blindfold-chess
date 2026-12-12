import { describe, expect, it, vi } from "vitest";

// The route module reads the period list from the records API module, which
// reaches the network client; nothing here calls it.
vi.mock("../../auth/api-client");

import { parseLeaderboardRoute } from "./leaderboard-route";

describe("parseLeaderboardRoute", () => {
  it("reads the board and the period it opens on", () => {
    expect(
      parseLeaderboardRoute({
        module: "legal_moves",
        key: "knight",
        period: "monthly",
      }),
    ).toEqual({ module: "legal_moves", key: "knight", period: "monthly" });
  });

  it("opens all time when the link names no period", () => {
    expect(
      parseLeaderboardRoute({ module: "square_colors", key: "default" }),
    ).toEqual({ module: "square_colors", key: "default", period: "all-time" });
  });

  it("names no board for an unknown module or period, or a missing or repeated param", () => {
    expect(
      parseLeaderboardRoute({ module: "not_a_module", key: "default" }),
    ).toBeNull();
    expect(
      parseLeaderboardRoute({
        module: "square_colors",
        key: "default",
        period: "daily",
      }),
    ).toBeNull();
    expect(parseLeaderboardRoute({ module: "square_colors" })).toBeNull();
    expect(
      parseLeaderboardRoute({
        module: ["square_colors", "legal_moves"],
        key: "default",
      }),
    ).toBeNull();
  });
});
