import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import {
  jsonResponse as json,
  captivePortalResponse as portalPage,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import { fetchProblemCatalog } from "./problem-catalog-api";

const api = vi.mocked(callMobileApi);

const summary = {
  id: "p1",
  title: "Mate in two",
  fen: "8/8/8/8/8/8/8/8 w - - 0 1",
};

beforeEach(() => {
  api.mockReset();
});

describe("fetchProblemCatalog", () => {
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
      json({ problems: [row, { ...row, likeCount: "2" }], hasMore: true }),
    );
    await expect(fetchProblemCatalog("puzzle", "popular", 2)).resolves.toEqual({
      problems: [row],
      page: 2,
      hasMore: true,
    });
    expect(api.mock.calls[0]?.[0]).toBe("/puzzles/browse?sort=popular&page=2");
    await fetchProblemCatalog("memoryPosition", "new", 1);
    expect(api.mock.calls[1]?.[0]).toBe(
      "/position-memory/browse?sort=new&page=1",
    );
  });

  it("keeps a problem whose author cannot be named, and an own unchecked one", async () => {
    const nameless = { ...row, author: null };
    const own = { ...row, author: null, self: true, checked: false };
    api.mockResolvedValue(json({ problems: [nameless, own], hasMore: false }));
    await expect(
      fetchProblemCatalog("puzzle", "new", 1),
    ).resolves.toMatchObject({
      problems: [nameless, own],
    });
  });

  it("is failed for a refusal, a non-JSON body and a body without the list", async () => {
    api.mockResolvedValueOnce(json({ error: "profileRequired" }, 403));
    await expect(fetchProblemCatalog("puzzle", "new", 1)).resolves.toBe(
      "failed",
    );
    api.mockResolvedValueOnce(portalPage());
    await expect(fetchProblemCatalog("puzzle", "new", 1)).resolves.toBe(
      "failed",
    );
    api.mockResolvedValueOnce(json({ hasMore: false }));
    await expect(fetchProblemCatalog("puzzle", "new", 1)).resolves.toBe(
      "failed",
    );
  });
});
