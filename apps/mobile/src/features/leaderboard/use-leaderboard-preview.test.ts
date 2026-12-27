import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { RankPeriod } from "../records/records-api";
import type { LeaderboardEntry } from "./leaderboard-api";

const fetchLeaderboardPage = vi.hoisted(() => vi.fn());
vi.mock("./leaderboard-api", () => ({ fetchLeaderboardPage }));

import {
  fetchLeaderboardPreview,
  useLeaderboardPreview,
} from "./use-leaderboard-preview";

const entry = (rank: number): LeaderboardEntry => ({
  rank,
  score: 40 - rank,
  incorrectAnswers: 0,
  timeTaken: 60,
  player: null,
  self: false,
});

/** Answers each period with rows of the given ranks, or with a failure. */
function serve(boards: Partial<Record<RankPeriod, number[] | "offline">>) {
  fetchLeaderboardPage.mockImplementation(
    async ({ period }: { period: RankPeriod }) => {
      const ranks = boards[period] ?? [];
      return ranks === "offline"
        ? { error: "offline" }
        : { entries: ranks.map(entry) };
    },
  );
}

beforeEach(() => {
  fetchLeaderboardPage.mockReset();
});
afterEach(cleanup);

describe("fetchLeaderboardPreview", () => {
  it("shows this week as soon as one member is on it, without reading all time", async () => {
    serve({ weekly: [1], "all-time": [1, 2, 3] });

    expect(await fetchLeaderboardPreview("legal_moves", "knight")).toEqual({
      period: "weekly",
      entries: [entry(1)],
    });
    expect(fetchLeaderboardPage.mock.calls).toEqual([
      [{ module: "legal_moves", key: "knight", period: "weekly", page: 1 }],
    ]);
  });

  it("falls back to all time when nobody is on this week's board", async () => {
    serve({ weekly: [], "all-time": [1, 2, 3, 4] });

    expect(await fetchLeaderboardPreview("legal_moves", "knight")).toEqual({
      period: "all-time",
      entries: [entry(1), entry(2), entry(3)],
    });
  });

  it("answers no rows for a board nobody has played", async () => {
    serve({});

    expect(await fetchLeaderboardPreview("legal_moves", "knight")).toEqual({
      period: "all-time",
      entries: [],
    });
  });

  it("does not pass a failed week off as an empty one", async () => {
    serve({ weekly: "offline", "all-time": [1] });

    expect(await fetchLeaderboardPreview("legal_moves", "knight")).toBeNull();
    expect(fetchLeaderboardPage).toHaveBeenCalledTimes(1);
  });
});

describe("useLeaderboardPreview", () => {
  const renderPreview = (key: string, active: boolean) =>
    renderHook(
      (props: { key: string; active: boolean }) =>
        useLeaderboardPreview("legal_moves", props.key, props.active),
      { initialProps: { key, active } },
    );

  it("reads nothing until it is active", async () => {
    serve({ weekly: [1] });
    const { result, rerender } = renderPreview("knight", false);
    expect(fetchLeaderboardPage).not.toHaveBeenCalled();

    rerender({ key: "knight", active: true });

    await waitFor(() => expect(result.current.state.status).toBe("loaded"));
  });

  it("keeps the rows of the same board while it is read again", async () => {
    serve({ weekly: [1] });
    const { result, rerender } = renderPreview("knight", true);
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));

    rerender({ key: "knight", active: false });
    fetchLeaderboardPage.mockReturnValue(new Promise(() => {}));
    rerender({ key: "knight", active: true });

    expect(result.current.state).toMatchObject({ entries: [entry(1)] });
  });

  it("never shows one board's rows for another, however late they arrive", async () => {
    let answerKnight = (_: unknown) => {};
    fetchLeaderboardPage.mockReturnValueOnce(
      new Promise((resolve) => {
        answerKnight = resolve;
      }),
    );
    const { result, rerender } = renderPreview("knight", true);
    fetchLeaderboardPage.mockReturnValue(new Promise(() => {}));
    rerender({ key: "bishop", active: true });

    await act(async () => answerKnight({ entries: [entry(1)] }));

    expect(result.current.state).toEqual({ status: "loading" });
  });
});
