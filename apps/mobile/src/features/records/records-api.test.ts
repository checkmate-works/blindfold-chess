import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  fetchOwnRanks,
  fetchRecordsDashboard,
  fetchRecordsResults,
} from "./records-api";

const api = vi.mocked(callMobileApi);

const run = {
  id: "r1",
  menuType: "legal_moves",
  leaderboardKey: "knight",
  score: 12,
  incorrectAnswers: 1,
  timeTaken: 60,
  createdAt: "2026-11-25T10:00:00.000Z",
};

beforeEach(() => {
  api.mockReset();
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-28T12:00:00"));
});

afterEach(() => {
  vi.useRealTimers();
});

describe("fetchRecordsDashboard", () => {
  it("asks for the period's edges and the menu, and parses the runs' dates", async () => {
    api.mockResolvedValue(
      json({
        availableMenuTypes: ["legal_moves", "not_a_menu"],
        selectedMenu: "legal_moves",
        sessions: [run],
        previousSessions: [],
      }),
    );

    const result = await fetchRecordsDashboard("thisWeek", "legal_moves");

    const path = api.mock.calls[0]?.[0] ?? "";
    const query = new URLSearchParams(path.split("?")[1]);
    expect(path.startsWith("/records/dashboard?")).toBe(true);
    expect(query.get("menu")).toBe("legal_moves");
    // This week runs from Monday (local midnight) to the next Monday; the
    // previous period is the week before.
    expect(new Date(query.get("currentStart") ?? "")).toEqual(
      new Date("2026-11-23T00:00:00"),
    );
    expect(new Date(query.get("previousStart") ?? "")).toEqual(
      new Date("2026-11-16T00:00:00"),
    );
    expect(result).toEqual({
      availableMenuTypes: ["legal_moves"],
      selectedMenu: "legal_moves",
      sessions: [{ ...run, createdAt: new Date(run.createdAt) }],
      previousSessions: [],
    });
  });

  it("leaves the menu out when the player has not picked one", async () => {
    api.mockResolvedValue(
      json({
        availableMenuTypes: [],
        selectedMenu: null,
        sessions: [],
        previousSessions: [],
      }),
    );
    await fetchRecordsDashboard("lastMonth", null);
    expect(api.mock.calls[0]?.[0]).not.toContain("menu=");
  });

  it("drops a run with a malformed field rather than the whole answer", async () => {
    api.mockResolvedValue(
      json({
        availableMenuTypes: ["legal_moves"],
        selectedMenu: "legal_moves",
        sessions: [run, { ...run, id: "r2", createdAt: "not a date" }],
        previousSessions: [],
      }),
    );
    const result = await fetchRecordsDashboard("thisWeek", null);
    expect("error" in result ? [] : result.sessions.map((s) => s.id)).toEqual([
      "r1",
    ]);
  });

  it("reports a failed request, a signed-out user and a body of the wrong shape", async () => {
    api.mockResolvedValueOnce(json({ error: "x" }, 500));
    expect(await fetchRecordsDashboard("thisWeek", null)).toEqual({
      error: "serverError",
    });
    api.mockResolvedValueOnce("signedOut");
    expect(await fetchRecordsDashboard("thisWeek", null)).toEqual({
      error: "signedOut",
    });
    api.mockResolvedValueOnce(json({ sessions: "nope" }));
    expect(await fetchRecordsDashboard("thisWeek", null)).toEqual({
      error: "serverError",
    });
  });
});

describe("fetchRecordsResults", () => {
  it("sends the key only with a menu, and reads back the key used", async () => {
    api.mockResolvedValue(
      json({
        items: [run],
        page: 1,
        totalPages: 2,
        menu: "legal_moves",
        key: "knight",
        availableMenuTypes: ["legal_moves"],
      }),
    );

    const result = await fetchRecordsResults({
      page: 1,
      menu: "legal_moves",
      key: null,
    });

    expect(api).toHaveBeenCalledWith(
      "/records/results?page=1&menu=legal_moves",
    );
    expect(result).toMatchObject({ key: "knight", totalPages: 2 });

    await fetchRecordsResults({ page: 2, menu: null, key: "white" });
    expect(api).toHaveBeenLastCalledWith("/records/results?page=2");
  });
});

describe("fetchOwnRanks", () => {
  it("reads the ranks and every board, in the server's order", async () => {
    api.mockResolvedValue(
      json({
        period: "weekly",
        ranks: [{ module: "legal_moves", key: "knight", rank: 3 }],
        boards: [
          { module: "square_colors", key: "default" },
          { module: "legal_moves", key: "knight" },
        ],
        expRank: 7,
      }),
    );

    expect(await fetchOwnRanks("weekly")).toEqual({
      ranks: [{ module: "legal_moves", key: "knight", rank: 3 }],
      boards: [
        { module: "square_colors", key: "default" },
        { module: "legal_moves", key: "knight" },
      ],
      expRank: 7,
    });
    expect(api).toHaveBeenCalledWith("/leaderboard/ranks?period=weekly");
  });

  it("reads an older server's answer, which has no boards or expRank, as null", async () => {
    api.mockResolvedValue(
      json({
        period: "all-time",
        ranks: [{ module: "square_colors", key: "default", rank: 12 }],
      }),
    );

    expect(await fetchOwnRanks("all-time")).toEqual({
      ranks: [{ module: "square_colors", key: "default", rank: 12 }],
      boards: null,
      expRank: null,
    });
  });

  it("drops malformed rows and boards rather than the whole answer", async () => {
    api.mockResolvedValue(
      json({
        ranks: [
          { module: "square_colors", key: "default", rank: "1" },
          { module: "legal_moves", key: "rook", rank: 2 },
        ],
        boards: [
          { module: "legal_moves" },
          { module: "legal_moves", key: "rook" },
        ],
      }),
    );

    expect(await fetchOwnRanks("monthly")).toEqual({
      ranks: [{ module: "legal_moves", key: "rook", rank: 2 }],
      boards: [{ module: "legal_moves", key: "rook" }],
      expRank: null,
    });
  });

  it("fails on an answer without ranks", async () => {
    api.mockResolvedValue(json({ boards: [] }));
    expect(await fetchOwnRanks("weekly")).toEqual({ error: "serverError" });
  });
});
