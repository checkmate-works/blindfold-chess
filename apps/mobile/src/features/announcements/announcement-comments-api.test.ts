import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import { fetchAnnouncementComments } from "./announcement-comments-api";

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
