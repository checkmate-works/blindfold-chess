import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import {
  jsonResponse as json,
  captivePortalResponse as portalPage,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  fetchPuzzle,
  fetchPuzzleCatalog,
  fetchPuzzleList,
} from "./puzzles-api";

const api = vi.mocked(callMobileApi);

const summary = {
  id: "p1",
  title: "Mate in two",
  fen: "8/8/8/8/8/8/8/8 w - - 0 1",
};

beforeEach(() => {
  api.mockReset();
});

describe("fetchPuzzleList", () => {
  it("returns the daily and featured puzzles of a well-formed body", async () => {
    api.mockResolvedValue(json({ daily: summary, featured: [summary] }));
    await expect(fetchPuzzleList()).resolves.toEqual({
      daily: summary,
      featured: [summary],
    });
  });

  it("resolves to failed, not a rejection, when a 2xx body is not JSON", async () => {
    api.mockResolvedValue(portalPage());
    await expect(fetchPuzzleList()).resolves.toBe("failed");
  });

  it("resolves to failed when a 2xx body has no featured array", async () => {
    api.mockResolvedValue(json({ daily: null, featured: "nope" }));
    await expect(fetchPuzzleList()).resolves.toBe("failed");
  });

  it("resolves to failed when the daily puzzle is malformed", async () => {
    api.mockResolvedValue(json({ daily: { id: 1 }, featured: [] }));
    await expect(fetchPuzzleList()).resolves.toBe("failed");
  });

  it("drops featured entries that miss a field instead of failing the list", async () => {
    api.mockResolvedValue(
      json({ daily: null, featured: [summary, { id: "p2" }] }),
    );
    await expect(fetchPuzzleList()).resolves.toEqual({
      daily: null,
      featured: [summary],
    });
  });

  it("resolves to failed when the request does not reach the server", async () => {
    api.mockResolvedValue("offline");
    await expect(fetchPuzzleList()).resolves.toBe("failed");
  });
});

describe("fetchPuzzle", () => {
  const puzzle = {
    ...summary,
    description: null,
    solutions: [[{ san: "Qh7+", note: null }]],
  };

  it("returns a well-formed puzzle", async () => {
    api.mockResolvedValue(json(puzzle));
    await expect(fetchPuzzle("p1")).resolves.toEqual(puzzle);
  });

  it("returns notFound on a 404", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    await expect(fetchPuzzle("p1")).resolves.toBe("notFound");
  });

  it("keeps the like count the page carries, and fails on one that is not a number", async () => {
    api.mockResolvedValueOnce(json({ ...puzzle, likeCount: 3 }));
    await expect(fetchPuzzle("p1")).resolves.toEqual({
      ...puzzle,
      likeCount: 3,
    });
    api.mockResolvedValueOnce(json({ ...puzzle, likeCount: "3" }));
    await expect(fetchPuzzle("p1")).resolves.toBe("failed");
  });

  it("resolves to failed, not a rejection, when a 2xx body is not JSON", async () => {
    api.mockResolvedValue(portalPage());
    await expect(fetchPuzzle("p1")).resolves.toBe("failed");
  });

  it("resolves to failed when a 2xx body lacks the solutions", async () => {
    api.mockResolvedValue(json({ ...summary, description: null }));
    await expect(fetchPuzzle("p1")).resolves.toBe("failed");
  });

  it("resolves to failed when a solution move has no san", async () => {
    api.mockResolvedValue(json({ ...puzzle, solutions: [[{ note: null }]] }));
    await expect(fetchPuzzle("p1")).resolves.toBe("failed");
  });
});

describe("fetchPuzzleCatalog", () => {
  const author = {
    userId: "u1",
    username: "bob",
    displayName: null,
    avatarUrl: null,
  };
  const row = {
    ...summary,
    description: null,
    createdAt: "2026-12-28T00:00:00.000Z",
    author,
    self: false,
    checked: true,
    likeCount: 2,
    liked: false,
    commentCount: 1,
  };

  it("asks for the page in the order chosen and drops malformed rows", async () => {
    api.mockResolvedValue(
      json({ puzzles: [row, { ...row, likeCount: "2" }], hasMore: true }),
    );
    await expect(fetchPuzzleCatalog("popular", 2)).resolves.toEqual({
      problems: [row],
      page: 2,
      hasMore: true,
    });
    expect(api.mock.calls[0]?.[0]).toBe("/puzzles/browse?sort=popular&page=2");
  });

  it("keeps a puzzle whose author cannot be named, and an own unchecked one", async () => {
    const nameless = { ...row, author: null };
    const own = { ...row, author: null, self: true, checked: false };
    api.mockResolvedValue(json({ puzzles: [nameless, own], hasMore: false }));
    await expect(fetchPuzzleCatalog("new", 1)).resolves.toMatchObject({
      problems: [nameless, own],
    });
  });

  it("is failed for a refusal, a non-JSON body and a body without the list", async () => {
    api.mockResolvedValueOnce(json({ error: "profileRequired" }, 403));
    await expect(fetchPuzzleCatalog("new", 1)).resolves.toBe("failed");
    api.mockResolvedValueOnce(portalPage());
    await expect(fetchPuzzleCatalog("new", 1)).resolves.toBe("failed");
    api.mockResolvedValueOnce(json({ hasMore: false }));
    await expect(fetchPuzzleCatalog("new", 1)).resolves.toBe("failed");
  });
});
