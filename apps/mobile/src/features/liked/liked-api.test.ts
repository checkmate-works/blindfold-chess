import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import {
  captivePortalResponse,
  jsonResponse as json,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  fetchLatestLikedKind,
  fetchLikedMemoryPositions,
  fetchLikedPuzzles,
} from "./liked-api";

const api = vi.mocked(callMobileApi);
const problem = { id: "p1", title: "Mate in two", fen: "8/8/8/8/8/8/8/8 w" };

beforeEach(() => {
  api.mockReset();
});

describe("the liked problems", () => {
  it.each([
    [fetchLikedPuzzles, "/puzzles/liked?page=2"],
    [fetchLikedMemoryPositions, "/position-memory/liked?page=2"],
  ])(
    "are read a page at a time, less a malformed entry",
    async (read, path) => {
      api.mockResolvedValue(
        json({ problems: [problem, { id: "p2" }], page: 2, hasMore: true }),
      );
      await expect(read(2)).resolves.toEqual({
        problems: [problem],
        page: 2,
        hasMore: true,
      });
      expect(api.mock.calls[0]?.[0]).toBe(path);
    },
  );

  it("fail on a body that is not a page", async () => {
    api.mockResolvedValue(captivePortalResponse());
    await expect(fetchLikedPuzzles(1)).resolves.toBe("failed");
  });
});

describe("fetchLatestLikedKind", () => {
  it("is null for no like, a kind this build does not list, and a failure", async () => {
    api.mockResolvedValueOnce(json({ kind: "sharedGame" }));
    await expect(fetchLatestLikedKind()).resolves.toBe("sharedGame");
    api.mockResolvedValueOnce(json({ kind: null }));
    await expect(fetchLatestLikedKind()).resolves.toBeNull();
    api.mockResolvedValueOnce(json({ kind: "article" }));
    await expect(fetchLatestLikedKind()).resolves.toBeNull();
    api.mockResolvedValueOnce("offline");
    await expect(fetchLatestLikedKind()).resolves.toBeNull();
  });
});
