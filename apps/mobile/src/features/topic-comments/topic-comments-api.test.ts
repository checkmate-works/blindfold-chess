import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// `failureCodeOf` stays real: a refused comment resolves to the code it
// reads out of the error body.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  announcementCommentTopic,
  commentErrorKey,
  deleteTopicComment,
  editTopicComment,
  fetchTopicComments,
  likeTopicComment,
  postTopicComment,
} from "./topic-comments-api";

const api = vi.mocked(callMobileApi);

const AUTHOR = {
  userId: "u2",
  username: "alice",
  displayName: "Alice",
  avatarUrl: "https://storage.test/a.webp",
};

const COMMENT = {
  id: "c1",
  threadId: null,
  body: "Nice update! https://example.test",
  createdAt: "2026-12-18T09:00:00.000Z",
  edited: false,
  author: AUTHOR,
  self: false,
};

const OWN = {
  id: "c2",
  threadId: "c1",
  body: "Thanks",
  createdAt: "2026-12-18T10:00:00.000Z",
  edited: true,
  author: null,
  self: true,
};

/** What the app keeps of a comment sent without the like's fields. */
const READ = { likeCount: 0, liked: false, checked: true };

beforeEach(() => {
  api.mockReset();
});

describe("fetchTopicComments", () => {
  it("reads the comments with the member's token, in the app's language", async () => {
    api.mockResolvedValue(json({ comments: [COMMENT, OWN] }));

    await expect(
      fetchTopicComments(announcementCommentTopic("a b", "pt-BR")),
    ).resolves.toEqual([
      { ...COMMENT, ...READ },
      { ...OWN, ...READ },
    ]);
    expect(api).toHaveBeenCalledWith(
      "/announcements/a%20b/comments?locale=pt-BR",
    );
  });

  it("keeps only the fields the app draws", async () => {
    api.mockResolvedValue(
      json({
        comments: [
          {
            ...COMMENT,
            images: ["https://storage.test/i.png"],
            author: { ...AUTHOR, bio: "unchecked" },
          },
        ],
      }),
    );

    await expect(
      fetchTopicComments(announcementCommentTopic("s", "en")),
    ).resolves.toEqual([{ ...COMMENT, ...READ }]);
  });

  it("reads an avatar of the wrong type as none", async () => {
    api.mockResolvedValue(
      json({ comments: [{ ...COMMENT, author: { ...AUTHOR, avatarUrl: 3 } }] }),
    );

    await expect(
      fetchTopicComments(announcementCommentTopic("s", "en")),
    ).resolves.toEqual([
      { ...COMMENT, ...READ, author: { ...AUTHOR, avatarUrl: null } },
    ]);
  });

  it("drops a malformed comment rather than the whole list", async () => {
    api.mockResolvedValue(
      json({
        comments: [
          COMMENT,
          { ...COMMENT, id: 1 },
          { ...COMMENT, body: null },
          { ...COMMENT, threadId: 5 },
          { ...COMMENT, edited: "no" },
          { ...COMMENT, author: null },
          { ...COMMENT, author: { ...AUTHOR, username: null } },
          "c3",
          OWN,
        ],
      }),
    );

    await expect(
      fetchTopicComments(announcementCommentTopic("s", "en")),
    ).resolves.toEqual([
      { ...COMMENT, ...READ },
      { ...OWN, ...READ },
    ]);
  });

  it("names no author on the viewer's own comment, whatever was sent", async () => {
    api.mockResolvedValue(json({ comments: [{ ...OWN, author: AUTHOR }] }));

    await expect(
      fetchTopicComments(announcementCommentTopic("s", "en")),
    ).resolves.toEqual([{ ...OWN, ...READ }]);
  });

  it("fails on a body without the comment list", async () => {
    api.mockResolvedValue(json({ items: [] }));
    await expect(
      fetchTopicComments(announcementCommentTopic("s", "en")),
    ).resolves.toBe("failed");
  });

  it("fails when the server refuses", async () => {
    api.mockResolvedValue(json({ error: "profileRequired" }, 403));
    await expect(
      fetchTopicComments(announcementCommentTopic("s", "en")),
    ).resolves.toBe("failed");
  });

  it("fails when the request never reached the server", async () => {
    api.mockResolvedValue("offline");
    await expect(
      fetchTopicComments(announcementCommentTopic("s", "en")),
    ).resolves.toBe("failed");
  });
});

describe("postTopicComment", () => {
  it("posts a comment in the app's language and resolves to its id", async () => {
    api.mockResolvedValue(json({ id: "new" }, 201));

    await expect(
      postTopicComment(announcementCommentTopic("a b", "pt-BR"), "Thanks!"),
    ).resolves.toEqual({ id: "new" });
    expect(api).toHaveBeenCalledWith(
      "/announcements/a%20b/comments?locale=pt-BR",
      { method: "POST", body: { body: "Thanks!" } },
    );
  });

  it("names the comment answered for a reply", async () => {
    api.mockResolvedValue(json({ id: "new" }, 201));
    const replyTo = { threadId: "t1", commentId: "c9" };

    await postTopicComment(
      announcementCommentTopic("news", "ja"),
      "Agreed",
      replyTo,
    );

    expect(api).toHaveBeenCalledWith("/announcements/news/comments?locale=ja", {
      method: "POST",
      body: { body: "Agreed", replyTo },
    });
  });

  it("resolves to the server's refusal code", async () => {
    api.mockResolvedValue(json({ error: "inappropriateContent" }, 422));

    await expect(
      postTopicComment(announcementCommentTopic("news", "ja"), "x"),
    ).resolves.toEqual({
      error: "inappropriateContent",
    });
  });

  it("resolves to the call's own failure, and to serverError for a 2xx with no id", async () => {
    api.mockResolvedValue("offline");
    await expect(
      postTopicComment(announcementCommentTopic("news", "ja"), "x"),
    ).resolves.toEqual({
      error: "offline",
    });

    api.mockResolvedValue(json({}, 201));
    await expect(
      postTopicComment(announcementCommentTopic("news", "ja"), "x"),
    ).resolves.toEqual({
      error: "serverError",
    });
  });
});

describe("a comment's like, review state and attachments", () => {
  const topic = announcementCommentTopic("s", "en");

  it("reads the like and, on the viewer's own comment, the review state", async () => {
    api.mockResolvedValue(
      json({
        comments: [
          { ...COMMENT, likeCount: 3, liked: true, checked: false },
          { ...OWN, likeCount: 1, liked: false, checked: false },
        ],
      }),
    );

    await expect(fetchTopicComments(topic)).resolves.toEqual([
      // Another member's comment is sent only once checked.
      { ...COMMENT, likeCount: 3, liked: true, checked: true },
      { ...OWN, likeCount: 1, liked: false, checked: false },
    ]);
  });

  it("keeps a position and a game, and nothing else of an attachment", async () => {
    api.mockResolvedValue(
      json({
        comments: [
          {
            ...COMMENT,
            attachments: {
              position: { fen: "8/8/8/8/8/8/8/K6k w - - 0 1", caption: "x" },
              game: { startingFen: null, moves: ["e4", "e5"], pgn: "[x]" },
              hasOther: false,
              images: ["https://storage.test/i.png"],
            },
          },
        ],
      }),
    );

    await expect(fetchTopicComments(topic)).resolves.toEqual([
      {
        ...COMMENT,
        ...READ,
        attachments: {
          position: { fen: "8/8/8/8/8/8/8/K6k w - - 0 1" },
          game: { startingFen: null, moves: ["e4", "e5"] },
          hasOther: false,
        },
      },
    ]);
  });

  it("says there is an attachment it cannot show for one of an unknown shape", async () => {
    api.mockResolvedValue(
      json({
        comments: [
          { ...COMMENT, attachments: { game: { moves: "e4" } } },
          { ...OWN, attachments: { hasOther: true } },
        ],
      }),
    );

    await expect(fetchTopicComments(topic)).resolves.toEqual([
      { ...COMMENT, ...READ, attachments: { hasOther: true } },
      { ...OWN, ...READ, attachments: { hasOther: true } },
    ]);
  });
});

describe("the viewer's own comment and like", () => {
  const topic = announcementCommentTopic("a b", "ja");

  it("edits with PATCH on the comment's own path", async () => {
    api.mockResolvedValue(json({ success: true }));

    await expect(editTopicComment(topic, "c/1", "New")).resolves.toEqual({
      ok: true,
    });
    expect(api).toHaveBeenCalledWith(
      "/announcements/a%20b/comments/c%2F1?locale=ja",
      { method: "PATCH", body: { body: "New" } },
    );
  });

  it("resolves an edit to the server's refusal code", async () => {
    api.mockResolvedValue(json({ error: "inappropriateContent" }, 422));
    await expect(editTopicComment(topic, "c1", "x")).resolves.toEqual({
      error: "inappropriateContent",
    });
  });

  it("deletes with DELETE, and counts a comment already gone as deleted", async () => {
    api.mockResolvedValue(json({ success: true }));
    await expect(deleteTopicComment(topic, "c1")).resolves.toEqual({
      ok: true,
    });
    expect(api).toHaveBeenCalledWith(
      "/announcements/a%20b/comments/c1?locale=ja",
      { method: "DELETE" },
    );

    api.mockResolvedValue(json({ error: "commentNotFound" }, 404));
    await expect(deleteTopicComment(topic, "c1")).resolves.toEqual({
      ok: true,
    });

    api.mockResolvedValue("offline");
    await expect(deleteTopicComment(topic, "c1")).resolves.toEqual({
      error: "offline",
    });
  });

  it("likes with POST and unlikes with DELETE, answering the like's state", async () => {
    api.mockResolvedValue(json({ liked: true, likeCount: 2 }));
    await expect(likeTopicComment(topic, "c1", true)).resolves.toEqual({
      liked: true,
      likeCount: 2,
    });
    expect(api).toHaveBeenCalledWith(
      "/announcements/a%20b/comments/c1/like?locale=ja",
      { method: "POST" },
    );

    api.mockResolvedValue(json({ liked: false, likeCount: 1 }));
    await likeTopicComment(topic, "c1", false);
    expect(api).toHaveBeenLastCalledWith(
      "/announcements/a%20b/comments/c1/like?locale=ja",
      { method: "DELETE" },
    );
  });
});

describe("commentErrorKey", () => {
  it("has words of its own for the refusals a member can act on", () => {
    expect(commentErrorKey("rateLimited")).toBe(
      "topicComments.errors.rateLimited",
    );
    expect(commentErrorKey("termsVersionMismatch")).toBe(
      "topicComments.errors.termsAcceptanceRequired",
    );
    expect(commentErrorKey("termsAcceptanceRequired")).toBe(
      "topicComments.errors.termsAcceptanceRequired",
    );
  });

  it("reads any other code as generic", () => {
    expect(commentErrorKey("temporarilyUnavailable")).toBe(
      "topicComments.errors.generic",
    );
  });
});

describe("the spoiler mark", () => {
  const PUZZLE = { path: "/puzzles/z1/comments", hasSpoilers: true };

  it("is read when the server sends it, and absent otherwise", async () => {
    api.mockResolvedValue(
      json({ comments: [{ ...COMMENT, spoiler: true }, OWN] }),
    );
    const comments = await fetchTopicComments(PUZZLE);
    expect(comments).toEqual([
      { ...COMMENT, ...READ, spoiler: true },
      { ...OWN, ...READ },
    ]);
  });

  it("is sent with a new comment and an edit, off as well as on", async () => {
    api.mockImplementation(async () => json({ id: "c9" }, 201));
    await postTopicComment(PUZZLE, "Qh7#", undefined, true);
    await editTopicComment(PUZZLE, "c9", "nice", false);
    expect(api.mock.calls.map(([, init]) => init)).toEqual([
      expect.objectContaining({ body: { body: "Qh7#", spoiler: true } }),
      expect.objectContaining({ body: { body: "nice", spoiler: false } }),
    ]);
  });

  it("is not sent under a topic without such comments", async () => {
    api.mockImplementation(async () => json({ id: "c9" }, 201));
    await postTopicComment(
      { path: "/chunks/a/comments" },
      "hi",
      undefined,
      true,
    );
    expect(api.mock.calls[0]?.[1]).toEqual(
      expect.objectContaining({ body: { body: "hi" } }),
    );
  });
});
