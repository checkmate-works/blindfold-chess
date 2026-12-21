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
  commentErrorKey,
  fetchAnnouncementComments,
  postAnnouncementComment,
} from "./announcement-comments-api";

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

beforeEach(() => {
  api.mockReset();
});

describe("fetchAnnouncementComments", () => {
  it("reads the comments with the member's token, in the app's language", async () => {
    api.mockResolvedValue(json({ comments: [COMMENT, OWN] }));

    await expect(fetchAnnouncementComments("a b", "pt-BR")).resolves.toEqual([
      COMMENT,
      OWN,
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

    await expect(fetchAnnouncementComments("s", "en")).resolves.toEqual([
      COMMENT,
    ]);
  });

  it("reads an avatar of the wrong type as none", async () => {
    api.mockResolvedValue(
      json({ comments: [{ ...COMMENT, author: { ...AUTHOR, avatarUrl: 3 } }] }),
    );

    await expect(fetchAnnouncementComments("s", "en")).resolves.toEqual([
      { ...COMMENT, author: { ...AUTHOR, avatarUrl: null } },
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

    await expect(fetchAnnouncementComments("s", "en")).resolves.toEqual([
      COMMENT,
      OWN,
    ]);
  });

  it("names no author on the viewer's own comment, whatever was sent", async () => {
    api.mockResolvedValue(json({ comments: [{ ...OWN, author: AUTHOR }] }));

    await expect(fetchAnnouncementComments("s", "en")).resolves.toEqual([OWN]);
  });

  it("fails on a body without the comment list", async () => {
    api.mockResolvedValue(json({ items: [] }));
    await expect(fetchAnnouncementComments("s", "en")).resolves.toBe("failed");
  });

  it("fails when the server refuses", async () => {
    api.mockResolvedValue(json({ error: "profileRequired" }, 403));
    await expect(fetchAnnouncementComments("s", "en")).resolves.toBe("failed");
  });

  it("fails when the request never reached the server", async () => {
    api.mockResolvedValue("offline");
    await expect(fetchAnnouncementComments("s", "en")).resolves.toBe("failed");
  });
});

describe("postAnnouncementComment", () => {
  it("posts a comment in the app's language and resolves to its id", async () => {
    api.mockResolvedValue(json({ id: "new" }, 201));

    await expect(
      postAnnouncementComment("a b", "pt-BR", "Thanks!"),
    ).resolves.toEqual({ id: "new" });
    expect(api).toHaveBeenCalledWith(
      "/announcements/a%20b/comments?locale=pt-BR",
      { method: "POST", body: { body: "Thanks!" } },
    );
  });

  it("names the comment answered for a reply", async () => {
    api.mockResolvedValue(json({ id: "new" }, 201));
    const replyTo = { threadId: "t1", commentId: "c9" };

    await postAnnouncementComment("news", "ja", "Agreed", replyTo);

    expect(api).toHaveBeenCalledWith("/announcements/news/comments?locale=ja", {
      method: "POST",
      body: { body: "Agreed", replyTo },
    });
  });

  it("resolves to the server's refusal code", async () => {
    api.mockResolvedValue(json({ error: "inappropriateContent" }, 422));

    await expect(postAnnouncementComment("news", "ja", "x")).resolves.toEqual({
      error: "inappropriateContent",
    });
  });

  it("resolves to the call's own failure, and to serverError for a 2xx with no id", async () => {
    api.mockResolvedValue("offline");
    await expect(postAnnouncementComment("news", "ja", "x")).resolves.toEqual({
      error: "offline",
    });

    api.mockResolvedValue(json({}, 201));
    await expect(postAnnouncementComment("news", "ja", "x")).resolves.toEqual({
      error: "serverError",
    });
  });
});

describe("commentErrorKey", () => {
  it("has words of its own for the refusals a member can act on", () => {
    expect(commentErrorKey("rateLimited")).toBe(
      "announcements.comments.errors.rateLimited",
    );
    expect(commentErrorKey("termsAcceptanceRequired")).toBe(
      "announcements.comments.errors.termsAcceptanceRequired",
    );
  });

  it("reads any other code as generic", () => {
    expect(commentErrorKey("temporarilyUnavailable")).toBe(
      "announcements.comments.errors.generic",
    );
  });
});
