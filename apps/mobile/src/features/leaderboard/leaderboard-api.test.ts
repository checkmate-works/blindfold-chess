import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// `failureCodeOf` stays real: the screen tells a member without a username
// apart by the code it reads out of the error body.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import { fetchLeaderboardPage } from "./leaderboard-api";
import { hasNextPage } from "./leaderboard-page";

const api = vi.mocked(callMobileApi);

const other = {
  rank: 1,
  score: 30,
  incorrectAnswers: 0,
  timeTaken: 75,
  player: {
    userId: "u2",
    username: "alice",
    displayName: "Alice",
    avatarUrl: null,
  },
  self: false,
};
const own = {
  rank: 2,
  score: 25,
  incorrectAnswers: 1,
  timeTaken: 80,
  player: null,
  self: true,
};
const page = {
  period: "weekly",
  module: "legal_moves",
  key: "knight",
  page: 1,
  pageSize: 50,
  totalCount: 2,
  entries: [other, own],
  viewerEntry: null,
  viewerHidden: false,
};
const params = {
  module: "legal_moves",
  key: "knight",
  period: "weekly" as const,
  page: 1,
};

beforeEach(() => {
  api.mockReset();
});

describe("fetchLeaderboardPage", () => {
  it("asks for the board, period and page, and reads the rows", async () => {
    api.mockResolvedValue(json(page));

    const result = await fetchLeaderboardPage(params);

    expect(api).toHaveBeenCalledWith(
      "/leaderboard/entries?module=legal_moves&key=knight&period=weekly&page=1",
    );
    expect(result).toEqual({
      page: 1,
      pageSize: 50,
      totalCount: 2,
      entries: [other, own],
      viewerEntry: null,
      viewerHidden: false,
    });
  });

  it("keeps only the id, the two names and the avatar of another member, whatever else the server sends", async () => {
    api.mockResolvedValue(
      json({
        ...page,
        entries: [
          {
            ...other,
            player: {
              ...other.player,
              avatarUrl: "https://example.com/a.png",
              bio: "hello",
            },
          },
        ],
        viewerEntry: { ...own, rank: 99, extra: true },
      }),
    );

    const result = await fetchLeaderboardPage(params);

    if ("error" in result) throw new Error(result.error);
    expect(result.entries[0]?.player).toEqual({
      userId: "u2",
      username: "alice",
      displayName: "Alice",
      avatarUrl: "https://example.com/a.png",
    });
    expect(result.viewerEntry).toEqual({ ...own, rank: 99 });
  });

  it("reads a missing or mistyped avatar as none instead of failing the page", async () => {
    for (const avatarUrl of [undefined, null, 7, { uri: "x" }]) {
      api.mockResolvedValueOnce(
        json({
          ...page,
          entries: [{ ...other, player: { ...other.player, avatarUrl } }],
        }),
      );

      const result = await fetchLeaderboardPage(params);

      if ("error" in result) throw new Error(result.error);
      expect(result.entries[0]?.player?.avatarUrl).toBeNull();
    }
  });

  it("fails the whole page on one malformed row instead of drawing the rest", async () => {
    const broken = [
      { ...other, score: "30" },
      { ...other, self: undefined },
      { ...other, player: { userId: "u2", username: null, displayName: null } },
      { ...other, player: { userId: 7, username: "x", displayName: null } },
      { ...other, player: "alice" },
    ];
    for (const row of broken) {
      api.mockResolvedValueOnce(json({ ...page, entries: [other, row] }));
      expect(await fetchLeaderboardPage(params)).toEqual({
        error: "serverError",
      });
    }
  });

  it("fails on a page whose counts or viewer row are not of the expected shape", async () => {
    const broken = [
      { ...page, totalCount: undefined },
      { ...page, viewerHidden: "no" },
      { ...page, viewerEntry: { rank: 3 } },
      { ...page, entries: "none" },
    ];
    for (const body of broken) {
      api.mockResolvedValueOnce(json(body));
      expect(await fetchLeaderboardPage(params)).toEqual({
        error: "serverError",
      });
    }
  });

  it("passes on the refusals the screen answers in its own way, and folds the rest into serverError", async () => {
    api.mockResolvedValueOnce(json({ error: "profileRequired" }, 403));
    expect(await fetchLeaderboardPage(params)).toEqual({
      error: "profileRequired",
    });
    api.mockResolvedValueOnce("signedOut");
    expect(await fetchLeaderboardPage(params)).toEqual({ error: "signedOut" });
    api.mockResolvedValueOnce("offline");
    expect(await fetchLeaderboardPage(params)).toEqual({ error: "offline" });
    api.mockResolvedValueOnce(json({ error: "banned" }, 403));
    expect(await fetchLeaderboardPage(params)).toEqual({
      error: "serverError",
    });
    api.mockResolvedValueOnce(json({ error: "invalidInput" }, 400));
    expect(await fetchLeaderboardPage(params)).toEqual({
      error: "serverError",
    });
  });
});

describe("hasNextPage", () => {
  it("goes by the board's count, not by how many rows came back", () => {
    // Two rows of the first 50 were of blocked members and left out.
    const first = {
      page: 1,
      pageSize: 50,
      totalCount: 51,
      entries: [],
      viewerEntry: null,
      viewerHidden: false,
    };
    expect(hasNextPage(first)).toBe(true);
    expect(hasNextPage({ ...first, page: 2 })).toBe(false);
    expect(hasNextPage({ ...first, totalCount: 50 })).toBe(false);
  });
});
