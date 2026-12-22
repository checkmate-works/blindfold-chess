import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { RankPeriod } from "../records/records-api";
import type { RankedPage } from "./leaderboard-page";
import { useLeaderboardPages } from "./use-leaderboard-pages";

vi.mock("expo-router", async () => {
  const { useEffect } = await import("react");
  return {
    useFocusEffect: (effect: () => () => void) => useEffect(effect, [effect]),
  };
});
// The module type-checks against the API client, which would load Supabase.
vi.mock("../../auth/api-client", () => ({}));

type Entry = {
  rank: number;
  self: boolean;
  player: { userId: string } | null;
};
type Page = RankedPage<Entry>;

function pageOf(page: number, userIds: string[], totalCount = 4): Page {
  return {
    page,
    pageSize: 2,
    totalCount,
    entries: userIds.map((userId, i) => ({
      rank: (page - 1) * 2 + i + 1,
      self: false,
      player: { userId },
    })),
    viewerEntry: null,
    viewerHidden: false,
  };
}

const fetchPage =
  vi.fn<
    (
      period: RankPeriod,
      page: number,
    ) => Promise<Page | { error: "profileRequired" | "serverError" }>
  >();

function shownIds(state: { status: string; rows?: { entry: Entry }[] }) {
  return state.rows?.map((row) => row.entry.player?.userId);
}

describe("useLeaderboardPages", () => {
  beforeEach(() => fetchPage.mockReset());

  it("appends the next page and takes a blocked member's row off", async () => {
    fetchPage.mockImplementation(async (_, page) =>
      page === 1 ? pageOf(1, ["a", "b"]) : pageOf(2, ["c", "d"]),
    );
    const { result } = renderHook(() =>
      useLeaderboardPages(fetchPage as never, "all-time"),
    );
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));

    await act(() => result.current.loadMore());
    expect(shownIds(result.current.state as never)).toEqual([
      "a",
      "b",
      "c",
      "d",
    ]);

    act(() => result.current.onBlocked("b"));
    expect(shownIds(result.current.state as never)).toEqual(["a", "c", "d"]);
  });

  it("keeps the rows when a further page fails", async () => {
    fetchPage.mockImplementation(async (_, page) =>
      page === 1 ? pageOf(1, ["a", "b"]) : { error: "serverError" },
    );
    const { result } = renderHook(() =>
      useLeaderboardPages(fetchPage as never, "all-time"),
    );
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));

    await act(() => result.current.loadMore());
    expect(shownIds(result.current.state as never)).toEqual(["a", "b"]);
    expect(result.current.state).toMatchObject({ more: "failed" });
  });

  it("drops the answer for a period no longer asked for", async () => {
    let answerAllTime: (page: Page) => void = () => {};
    fetchPage.mockImplementation((period) =>
      period === "all-time"
        ? new Promise((resolve) => {
            answerAllTime = resolve;
          })
        : Promise.resolve(pageOf(1, ["week"])),
    );
    const { result } = renderHook(() =>
      useLeaderboardPages(fetchPage as never, "all-time"),
    );

    act(() => result.current.changePeriod("weekly"));
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));
    await act(async () => answerAllTime(pageOf(1, ["all"])));

    expect(shownIds(result.current.state as never)).toEqual(["week"]);
  });

  it("offers an account when the board needs one, and fails without a board", async () => {
    fetchPage.mockResolvedValue({ error: "profileRequired" });
    const { result } = renderHook(() =>
      useLeaderboardPages(fetchPage as never, "all-time"),
    );
    await waitFor(() => expect(result.current.state.status).toBe("signUp"));

    const unknown = renderHook(() => useLeaderboardPages(null, "all-time"));
    expect(unknown.result.current.state.status).toBe("failed");
  });
});
