import { beforeEach, describe, expect, it, vi } from "vitest";

// The real module loads the Supabase client; `errorCodeOf` only reads the
// body's `error`, so it is restated here.
vi.mock("../../auth/api-client", () => ({
  callMobileApi: vi.fn(),
  errorCodeOf: async (response: Response) => {
    const body = (await response.json().catch(() => undefined)) as
      { error?: unknown } | undefined;
    return typeof body?.error === "string" ? body.error : undefined;
  },
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  setContentLike,
  fetchLikeState,
  likePath,
  resetSharedGameLikesForTests,
  toggleLike,
  writeLike,
} from "./likes-api";

const api = vi.mocked(callMobileApi);

const puzzle = { kind: "puzzle", id: "p 1" } as const;
const announcement = {
  kind: "announcement",
  slug: "new-dojo",
  locale: "pt-BR",
} as const;

const sharedGame = { kind: "sharedGame", id: "g 1" } as const;

beforeEach(() => {
  api.mockReset();
  resetSharedGameLikesForTests();
});

describe("likePath", () => {
  it("encodes the puzzle id and the announcement's locale", () => {
    expect(likePath(puzzle)).toBe("/puzzles/p%201/like");
    expect(likePath({ kind: "memoryPosition", id: "m 1" })).toBe(
      "/position-memory/m%201/like",
    );
    expect(likePath(announcement)).toBe(
      "/announcements/new-dojo/like?locale=pt-BR",
    );
    expect(likePath(sharedGame)).toBe("/games/shared/g%201/like");
  });
});

describe("fetchLikeState", () => {
  it("reads without a token when signed out", async () => {
    api.mockResolvedValue(json({ liked: false, likeCount: 2 }));

    await expect(fetchLikeState(puzzle, false)).resolves.toEqual({
      liked: false,
      likeCount: 2,
    });
    expect(api).toHaveBeenCalledWith("/puzzles/p%201/like", {
      anonymous: true,
    });
  });

  it("is failed for a body without the fields", async () => {
    api.mockResolvedValue(json({ liked: "yes" }));
    await expect(fetchLikeState(puzzle, true)).resolves.toBe("failed");
  });
});

describe("toggleLike", () => {
  it("returns the server's state", async () => {
    api.mockResolvedValue(json({ liked: true, likeCount: 3 }));

    await expect(toggleLike(announcement)).resolves.toEqual({
      liked: true,
      likeCount: 3,
    });
    expect(api).toHaveBeenCalledWith(
      "/announcements/new-dojo/like?locale=pt-BR",
      { method: "POST" },
    );
  });

  it("tells a missing username apart from other refusals", async () => {
    api.mockResolvedValue(json({ error: "profileRequired" }, 403));
    await expect(toggleLike(puzzle)).resolves.toBe("profileRequired");

    api.mockResolvedValue(json({ error: "blocked" }, 403));
    await expect(toggleLike(puzzle)).resolves.toBe("failed");
  });

  it("passes signedOut through and treats offline as failed", async () => {
    api.mockResolvedValue("signedOut");
    await expect(toggleLike(puzzle)).resolves.toBe("signedOut");

    api.mockResolvedValue("offline");
    await expect(toggleLike(puzzle)).resolves.toBe("failed");
  });
});

describe("a published game's like", () => {
  it("is read from the game itself, keeping only the like's fields", async () => {
    api.mockResolvedValue(
      json({ id: "g 1", title: "A win", liked: true, likeCount: 4 }),
    );

    await expect(fetchLikeState(sharedGame, true)).resolves.toEqual({
      liked: true,
      likeCount: 4,
    });
    expect(api).toHaveBeenCalledWith("/games/shared/g%201", {
      anonymous: false,
    });
  });

  it("unlikes with DELETE when the last read said it was liked", async () => {
    api.mockResolvedValueOnce(json({ liked: true, likeCount: 4 }));
    await fetchLikeState(sharedGame, true);

    api.mockResolvedValueOnce(json({ liked: false, likeCount: 3 }));
    await expect(toggleLike(sharedGame)).resolves.toEqual({
      liked: false,
      likeCount: 3,
    });
    expect(api).toHaveBeenLastCalledWith("/games/shared/g%201/like", {
      method: "DELETE",
    });

    // The answer is the like now known: the next press likes again.
    api.mockResolvedValueOnce(json({ liked: true, likeCount: 4 }));
    await toggleLike(sharedGame);
    expect(api).toHaveBeenLastCalledWith("/games/shared/g%201/like", {
      method: "POST",
    });
  });

  it("reads the like first when none is known yet", async () => {
    api
      .mockResolvedValueOnce(json({ liked: false, likeCount: 0 }))
      .mockResolvedValueOnce(json({ liked: true, likeCount: 1 }));

    await expect(toggleLike(sharedGame)).resolves.toEqual({
      liked: true,
      likeCount: 1,
    });
    expect(api.mock.calls.map((call) => call[0])).toEqual([
      "/games/shared/g%201",
      "/games/shared/g%201/like",
    ]);
    expect(api.mock.calls[1]?.[1]).toEqual({ method: "POST" });
  });

  it("does not let a read that overlapped a press overwrite the press's answer", async () => {
    api.mockResolvedValueOnce(json({ liked: false, likeCount: 0 }));
    await fetchLikeState(sharedGame, true);

    let answerRead: (response: Response) => void = () => undefined;
    api.mockReturnValueOnce(
      new Promise<Response>((resolve) => {
        answerRead = resolve;
      }),
    );
    const read = fetchLikeState(sharedGame, true);
    api.mockResolvedValueOnce(json({ liked: true, likeCount: 1 }));
    await toggleLike(sharedGame);
    answerRead(json({ liked: false, likeCount: 0 }));
    await read;

    api.mockResolvedValueOnce(json({ liked: false, likeCount: 0 }));
    await toggleLike(sharedGame);
    expect(api).toHaveBeenLastCalledWith("/games/shared/g%201/like", {
      method: "DELETE",
    });
  });

  it("fails without a write when the first read fails", async () => {
    api.mockResolvedValueOnce("offline");
    await expect(toggleLike(sharedGame)).resolves.toBe("failed");
    expect(api).toHaveBeenCalledTimes(1);
  });
});

describe("setContentLike", () => {
  it("sets a puzzle's like by name, since its POST would toggle", async () => {
    api.mockImplementation(async () => json({ liked: true, likeCount: 1 }));
    await setContentLike(puzzle, true);
    expect(api).toHaveBeenLastCalledWith("/puzzles/p%201/like", {
      method: "PUT",
    });
    await setContentLike(puzzle, false);
    expect(api).toHaveBeenLastCalledWith("/puzzles/p%201/like", {
      method: "DELETE",
    });
  });

  it("does the same for a position-memory problem", async () => {
    api.mockImplementation(async () => json({ liked: true, likeCount: 1 }));
    await setContentLike({ kind: "memoryPosition", id: "m1" }, true);
    expect(api).toHaveBeenLastCalledWith("/position-memory/m1/like", {
      method: "PUT",
    });
  });
});

describe("writeLike", () => {
  const path = "/games/shared/g/comments/c/like";

  it("sends the method it is given and returns the server's state", async () => {
    api.mockResolvedValueOnce(json({ liked: false, likeCount: 3 }));
    await expect(writeLike(path, "DELETE")).resolves.toEqual({
      liked: false,
      likeCount: 3,
    });
    expect(api).toHaveBeenCalledWith(path, { method: "DELETE" });
  });

  it("names a missing username, passes signedOut through, and fails otherwise", async () => {
    api.mockResolvedValueOnce(json({ error: "profileRequired" }, 403));
    await expect(writeLike(path, "POST")).resolves.toBe("profileRequired");
    api.mockResolvedValueOnce("signedOut");
    await expect(writeLike(path, "POST")).resolves.toBe("signedOut");
    api.mockResolvedValueOnce(json({ error: "moderation.blocked" }, 403));
    await expect(writeLike(path, "POST")).resolves.toBe("failed");
    api.mockResolvedValueOnce(json({ liked: "yes" }));
    await expect(writeLike(path, "POST")).resolves.toBe("failed");
  });
});

describe("a chunk's like", () => {
  const chunk = { kind: "chunk", slug: "rook battery" } as const;

  it("is read from the chunk's page and written away from the like last read", async () => {
    api.mockResolvedValueOnce(
      json({ slug: "rook battery", liked: true, likeCount: 4 }),
    );
    await expect(fetchLikeState(chunk, true)).resolves.toEqual({
      liked: true,
      likeCount: 4,
    });
    expect(api).toHaveBeenCalledWith("/chunks/rook%20battery", {
      anonymous: false,
    });

    api.mockResolvedValueOnce(json({ liked: false, likeCount: 3 }));
    await toggleLike(chunk);
    expect(api).toHaveBeenLastCalledWith("/chunks/rook%20battery/like", {
      method: "DELETE",
    });
  });

  it("is kept apart from a published game's of the same name", async () => {
    api.mockResolvedValueOnce(json({ liked: true, likeCount: 1 }));
    await fetchLikeState({ kind: "sharedGame", id: "rook battery" }, true);

    // Nothing is known of the chunk yet: its like is read, then set.
    api
      .mockResolvedValueOnce(json({ liked: false, likeCount: 0 }))
      .mockResolvedValueOnce(json({ liked: true, likeCount: 1 }));
    await toggleLike(chunk);
    expect(api).toHaveBeenLastCalledWith("/chunks/rook%20battery/like", {
      method: "POST",
    });
  });
});
