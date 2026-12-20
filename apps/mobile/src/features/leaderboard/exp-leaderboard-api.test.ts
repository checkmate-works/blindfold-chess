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
import { fetchExpLeaderboardPage } from "./exp-leaderboard-api";

const api = vi.mocked(callMobileApi);

const other = {
  rank: 1,
  totalExp: 1200,
  level: 9,
  player: {
    userId: "u2",
    username: "alice",
    displayName: "Alice",
    avatarUrl: null,
  },
  self: false,
};
const own = { rank: 2, totalExp: 900, level: 7, player: null, self: true };
const page = {
  period: "weekly",
  page: 1,
  pageSize: 20,
  totalCount: 2,
  entries: [other, own],
  viewerEntry: null,
  viewerHidden: false,
};

describe("fetchExpLeaderboardPage", () => {
  beforeEach(() => api.mockReset());

  it("asks for the period and page, and reads the page", async () => {
    api.mockResolvedValue(json(page));

    const result = await fetchExpLeaderboardPage({ period: "weekly", page: 2 });

    expect(api).toHaveBeenCalledWith("/leaderboard/exp?period=weekly&page=2");
    expect(result).toEqual({
      page: 1,
      pageSize: 20,
      totalCount: 2,
      entries: [other, own],
      viewerEntry: null,
      viewerHidden: false,
    });
  });

  it("keeps of another member only the id, the names and the avatar", async () => {
    api.mockResolvedValue(
      json({
        ...page,
        entries: [
          {
            ...other,
            player: { ...other.player, bio: "hi", avatarUrl: 3 },
          },
        ],
      }),
    );

    const result = await fetchExpLeaderboardPage({ period: "weekly", page: 1 });

    expect("entries" in result && result.entries[0]?.player).toEqual({
      userId: "u2",
      username: "alice",
      displayName: "Alice",
      avatarUrl: null,
    });
  });

  it("fails the whole page on one malformed row", async () => {
    api.mockResolvedValue(
      json({ ...page, entries: [other, { ...own, level: "7" }] }),
    );

    expect(
      await fetchExpLeaderboardPage({ period: "weekly", page: 1 }),
    ).toEqual({ error: "serverError" });
  });

  it("tells a member without a username apart", async () => {
    api.mockResolvedValue(json({ error: "profileRequired" }, 403));

    expect(
      await fetchExpLeaderboardPage({ period: "all-time", page: 1 }),
    ).toEqual({ error: "profileRequired" });
  });
});
