import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// `failureCodeOf` stays real: what the screens see of a refusal is the code
// it reads out of the error body.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  asGameComment,
  createGameComment,
  deleteGameComment,
  editGameComment,
  fetchGameComments,
  gameCommentErrorKey,
  likeGameComment,
  type GameComment,
} from "./game-comments-api";

const api = vi.mocked(callMobileApi);

beforeEach(() => {
  api.mockReset();
});

const author = {
  userId: "u-1",
  username: "magnus",
  displayName: "Magnus",
  avatarUrl: null,
};

function wire(overrides: Record<string, unknown> = {}) {
  return {
    id: "c-1",
    ply: 3,
    parentId: null,
    threadId: null,
    body: "Nice move",
    createdAt: "2026-12-20T10:00:00.000Z",
    edited: false,
    likeCount: 2,
    liked: false,
    author,
    self: false,
    checked: true,
    ...overrides,
  };
}

describe("asGameComment", () => {
  it("keeps only the fields the app draws", () => {
    const comment = asGameComment(
      wire({ author: { ...author, email: "x@example.com" }, extra: 1 }),
    );
    expect(comment).toEqual(wire());
  });

  it("drops another member's comment without an author it can name", () => {
    expect(asGameComment(wire({ author: null }))).toBeNull();
    expect(asGameComment(wire({ author: { userId: "u-1" } }))).toBeNull();
  });

  it("drops an author sent on the viewer's own comment and keeps its check state", () => {
    expect(
      asGameComment(wire({ self: true, checked: false, author })),
    ).toMatchObject({ self: true, author: null, checked: false });
  });

  it("counts another member's comment as checked whatever the field says", () => {
    expect(asGameComment(wire({ checked: false }))?.checked).toBe(true);
  });

  it("refuses a ply that is not a move index or null", () => {
    expect(asGameComment(wire({ ply: -1 }))).toBeNull();
    expect(asGameComment(wire({ ply: 1.5 }))).toBeNull();
    expect(asGameComment(wire({ ply: null }))?.ply).toBeNull();
  });
});

describe("fetchGameComments", () => {
  it("reads the game's comments, dropping one of the wrong shape", async () => {
    api.mockResolvedValueOnce(
      json({ comments: [wire(), { id: "broken" }, wire({ id: "c-2" })] }),
    );
    const comments = await fetchGameComments("g 1");
    expect(api).toHaveBeenCalledWith("/games/shared/g%201/comments");
    expect(
      comments === "failed" || comments === "notFound"
        ? comments
        : comments.map((c) => c.id),
    ).toEqual(["c-1", "c-2"]);
  });

  it("is notFound for a game the viewer may not see, failed otherwise", async () => {
    api.mockResolvedValueOnce(json({ error: "notFound" }, 404));
    await expect(fetchGameComments("g")).resolves.toBe("notFound");
    api.mockResolvedValueOnce("offline");
    await expect(fetchGameComments("g")).resolves.toBe("failed");
    api.mockResolvedValueOnce(json({ items: [] }));
    await expect(fetchGameComments("g")).resolves.toBe("failed");
  });
});

describe("createGameComment", () => {
  it("posts a comment on a move with the trimmed text", async () => {
    api.mockResolvedValueOnce(
      json(
        { comment: wire({ self: true, checked: false, author: null }) },
        201,
      ),
    );
    const result = await createGameComment("g", { ply: 3 }, "  Nice move \n");
    expect(api).toHaveBeenCalledWith("/games/shared/g/comments", {
      method: "POST",
      body: { body: "Nice move", ply: 3 },
    });
    expect(result).toEqual({
      comment: expect.objectContaining({ self: true, checked: false }),
    });
  });

  it("posts a reply by its parent alone, leaving the ply to the server", async () => {
    api.mockResolvedValueOnce(json({ comment: wire({ self: true }) }, 201));
    await createGameComment("g", { parentId: "c-1" }, "Thanks");
    expect(api).toHaveBeenCalledWith("/games/shared/g/comments", {
      method: "POST",
      body: { body: "Thanks", parentId: "c-1" },
    });
  });

  it("posts a comment on the whole game with a null ply", async () => {
    api.mockResolvedValueOnce(json({ comment: wire({ self: true }) }, 201));
    await createGameComment("g", { ply: null }, "Good game");
    expect(api).toHaveBeenCalledWith("/games/shared/g/comments", {
      method: "POST",
      body: { body: "Good game", ply: null },
    });
  });

  it("passes the server's refusal code through", async () => {
    api.mockResolvedValueOnce(
      json({ error: "moderation.inappropriateContent" }, 422),
    );
    await expect(createGameComment("g", { ply: 0 }, "x")).resolves.toEqual({
      error: "moderation.inappropriateContent",
    });
  });

  it("is a serverError when a 2xx carries no comment", async () => {
    api.mockResolvedValueOnce(json({ ok: true }, 201));
    await expect(createGameComment("g", { ply: 0 }, "x")).resolves.toEqual({
      error: "serverError",
    });
  });
});

describe("editGameComment", () => {
  const own: GameComment = {
    ...wire({ self: true, author: null }),
    author: null,
  } as GameComment;

  it("patches the text and, without a comment in the answer, marks the old one edited and unchecked", async () => {
    api.mockResolvedValueOnce(json({ success: true }));
    const result = await editGameComment("g", own, " Better ");
    expect(api).toHaveBeenCalledWith("/games/shared/g/comments/c-1", {
      method: "PATCH",
      body: { body: "Better" },
    });
    expect(result).toEqual({
      comment: { ...own, body: "Better", edited: true, checked: false },
    });
  });

  it("takes the server's comment when the answer carries one", async () => {
    api.mockResolvedValueOnce(
      json({
        comment: wire({
          self: true,
          author: null,
          body: "Server",
          edited: true,
          checked: true,
        }),
      }),
    );
    const result = await editGameComment("g", own, "Better");
    expect(result).toEqual({
      comment: expect.objectContaining({ body: "Server", checked: true }),
    });
  });

  it("is notFound for a comment that is not the viewer's", async () => {
    api.mockResolvedValueOnce(json({ error: "notFound" }, 404));
    await expect(editGameComment("g", own, "x")).resolves.toEqual({
      error: "notFound",
    });
  });
});

describe("deleteGameComment", () => {
  it("deletes the comment", async () => {
    api.mockResolvedValueOnce(json({ success: true }));
    await expect(deleteGameComment("g", "c 1")).resolves.toEqual({ ok: true });
    expect(api).toHaveBeenCalledWith("/games/shared/g/comments/c%201", {
      method: "DELETE",
    });
  });
});

describe("likeGameComment", () => {
  it("likes with POST and unlikes with DELETE on the comment's like route", async () => {
    api.mockResolvedValueOnce(json({ liked: true, likeCount: 3 }));
    await expect(likeGameComment("g", "c", true)).resolves.toEqual({
      liked: true,
      likeCount: 3,
    });
    expect(api).toHaveBeenLastCalledWith("/games/shared/g/comments/c/like", {
      method: "POST",
    });
    api.mockResolvedValueOnce(json({ liked: false, likeCount: 2 }));
    await likeGameComment("g", "c", false);
    expect(api).toHaveBeenLastCalledWith("/games/shared/g/comments/c/like", {
      method: "DELETE",
    });
  });
});

describe("gameCommentErrorKey", () => {
  it("gives the server's refusals their own words and every other code the generic ones", () => {
    expect(gameCommentErrorKey("moderation.inappropriateContent")).toBe(
      "sharedGames.comments.errors.inappropriate",
    );
    expect(gameCommentErrorKey("moderation.termsAcceptanceRequired")).toBe(
      "sharedGames.comments.errors.termsRequired",
    );
    expect(gameCommentErrorKey("moderation.blocked")).toBe(
      "sharedGames.comments.errors.blocked",
    );
    expect(gameCommentErrorKey("profileRequired")).toBe(
      "sharedGames.comments.errors.profileRequired",
    );
    expect(gameCommentErrorKey("not_found")).toBe(
      "sharedGames.comments.errors.notFound",
    );
    expect(gameCommentErrorKey("invalid_input")).toBe(
      "sharedGames.comments.errors.generic",
    );
  });
});
