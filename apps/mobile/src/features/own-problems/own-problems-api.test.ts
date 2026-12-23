import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import {
  captivePortalResponse,
  jsonResponse as json,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import { fetchOwnProblems, fetchPublishedCounts } from "./own-problems-api";

const api = vi.mocked(callMobileApi);

const problem = {
  id: "p1",
  title: "Mate in two",
  fen: "8/8/8/8/8/8/8/8 w - - 0 1",
  createdAt: "2026-12-01T00:00:00.000Z",
  likeCount: 2,
  commentCount: 0,
};

beforeEach(() => {
  api.mockReset();
});

describe("fetchOwnProblems", () => {
  it.each([
    ["puzzle", "/puzzles/mine?page=2"],
    ["memoryPosition", "/position-memory/mine?page=2"],
  ] as const)("reads a page of the %s list", async (kind, path) => {
    const page = { problems: [problem], page: 2, hasMore: false };
    api.mockResolvedValue(json(page));
    await expect(fetchOwnProblems(kind, 2)).resolves.toEqual(page);
    expect(api.mock.calls[0]?.[0]).toBe(path);
  });

  it("drops an entry that misses a field", async () => {
    api.mockResolvedValue(
      json({
        problems: [problem, { ...problem, likeCount: undefined }],
        page: 1,
        hasMore: false,
      }),
    );
    await expect(fetchOwnProblems("puzzle", 1)).resolves.toMatchObject({
      problems: [problem],
    });
  });

  it("fails on a body that is not a page, and when signed out", async () => {
    api.mockResolvedValueOnce(captivePortalResponse());
    await expect(fetchOwnProblems("puzzle", 1)).resolves.toBe("failed");
    api.mockResolvedValueOnce("signedOut");
    await expect(fetchOwnProblems("puzzle", 1)).resolves.toBe("failed");
  });
});

describe("fetchPublishedCounts", () => {
  it("reads the three counts and fails when one is missing", async () => {
    const counts = { puzzles: 1, memoryPositions: 2, games: 3 };
    api.mockResolvedValueOnce(json(counts));
    await expect(fetchPublishedCounts()).resolves.toEqual(counts);
    api.mockResolvedValueOnce(json({ puzzles: 1 }));
    await expect(fetchPublishedCounts()).resolves.toBe("failed");
  });
});
