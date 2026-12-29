import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("../../auth/api-client");

import {
  jsonResponse as json,
  captivePortalResponse as portalPage,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  fetchNotificationPage,
  fetchUnreadNotificationCount,
  markNotificationsRead,
} from "./notifications-api";

const api = vi.mocked(callMobileApi);

const notification = {
  id: "n-1",
  kind: "announcement",
  slug: "app-release",
  title: "The app is out",
  createdAt: "2026-12-01T00:00:00.000Z",
  read: false,
};

const actor = {
  userId: "u-2",
  username: "bob",
  displayName: null,
  avatarUrl: "https://cdn.example/bob.png",
};
const base = { createdAt: "2026-12-01T00:00:00.000Z", read: true };

beforeEach(() => {
  api.mockReset();
});

describe("fetchNotificationPage", () => {
  it.each([
    ["personal", "member,game,topic,chunk,problem,problemEditRequest"],
    ["announcements", "announcement"],
  ] as const)(
    "asks for the page of the %s tab's kinds, in the app's language",
    async (tab, kinds) => {
      api.mockResolvedValue(
        json({ items: [], page: 2, totalPages: 2, unreadCount: 0 }),
      );
      await fetchNotificationPage(tab, 2, "pt-BR");
      expect(api).toHaveBeenCalledWith(
        `/notifications?page=2&locale=pt-BR&kinds=${kinds}`,
      );
    },
  );

  it("keeps well-formed items of a known kind and drops the rest", async () => {
    const follow = { ...base, id: "n-2", kind: "follow", actor };
    const joinLike = { ...base, id: "n-3", kind: "joinLike", actor };
    const rankUpdateLike = {
      ...base,
      id: "n-4",
      kind: "rankUpdateLike",
      actor,
      module: "square_colors",
      leaderboardKey: "default",
    };
    const commentReply = {
      ...base,
      id: "n-5",
      kind: "commentReply",
      actor,
      slug: "app-release",
      title: "The app is out",
    };
    api.mockResolvedValue(
      json({
        items: [
          notification,
          { ...follow, extra: "not passed on" },
          joinLike,
          rankUpdateLike,
          commentReply,
          { ...notification, id: "n-6", read: "no" },
          { ...base, id: "n-7", kind: "puzzleForked", actor },
          { ...base, id: "n-8", kind: "follow" },
          { ...base, id: "n-9", kind: "rankUpdateLike", actor },
          { ...base, id: "n-10", kind: "commentLike", actor, slug: "x" },
        ],
        page: 1,
        totalPages: 1,
        unreadCount: 3,
      }),
    );
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toEqual({
      items: [notification, follow, joinLike, rankUpdateLike, commentReply],
      page: 1,
      totalPages: 1,
      unreadCount: 3,
    });
  });

  it("keeps the game notifications, with the comment and its move, and drops a malformed one", async () => {
    const gameComment = {
      ...base,
      id: "g-1",
      kind: "gameComment",
      actor,
      gameId: "game-1",
      commentId: "c-1",
      ply: 12,
    };
    const gameCommentReply = {
      ...gameComment,
      id: "g-2",
      kind: "gameCommentReply",
      commentId: "c-2",
      ply: null,
    };
    const gameCommentLike = {
      ...gameComment,
      id: "g-3",
      kind: "gameCommentLike",
      ply: 0,
    };
    const gameLike = {
      ...base,
      id: "g-4",
      kind: "gameLike",
      actor,
      gameId: "game-1",
    };
    api.mockResolvedValue(
      json({
        items: [
          gameComment,
          gameCommentReply,
          gameCommentLike,
          gameLike,
          { ...gameComment, id: "g-5", commentId: undefined },
          { ...gameComment, id: "g-6", ply: -1 },
          { ...gameComment, id: "g-7", ply: "3" },
          { ...gameComment, id: "g-8", ply: undefined },
          { ...gameLike, id: "g-9", gameId: 5 },
        ],
        page: 1,
        totalPages: 1,
        unreadCount: 0,
      }),
    );
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toEqual({
      items: [gameComment, gameCommentReply, gameCommentLike, gameLike],
      page: 1,
      totalPages: 1,
      unreadCount: 0,
    });
  });

  it("reads what was done to the player's post, and a followed member's new post", async () => {
    const postComment = {
      ...base,
      id: "p-1",
      kind: "postComment",
      actor,
      topicKind: "squares",
      topicKey: "e4",
      postId: "post-1",
    };
    const kinds = ["postReply", "postLike", "followedPost"].map((kind, i) => ({
      ...postComment,
      id: `p-${i + 2}`,
      kind,
      topicKind: "openings",
      topicKey: "sicilian-defense",
    }));
    api.mockResolvedValue(
      json({
        items: [
          postComment,
          ...kinds,
          // A kind of topic this version has no screen for, and a post
          // without its id, are dropped.
          { ...postComment, id: "p-8", topicKind: "chunks" },
          { ...postComment, id: "p-9", postId: undefined },
        ],
        page: 1,
        totalPages: 1,
        unreadCount: 0,
      }),
    );
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toEqual({
      items: [postComment, ...kinds],
      page: 1,
      totalPages: 1,
      unreadCount: 0,
    });
  });

  it("reads what was done to the player's chunk, with the chunk it opens", async () => {
    const kinds = [
      "chunkComment",
      "chunkCommentReply",
      "chunkCommentLike",
      "chunkLike",
      "chunkEditRequest",
      "chunkEditRequestAccepted",
    ];
    const items = kinds.map((kind, i) => ({
      ...base,
      id: `c-${i}`,
      kind,
      actor,
      slug: "rook-battery",
      title: "Rook battery",
      ...(kind.startsWith("chunkComment") ? { commentId: `m-${i}` } : {}),
    }));
    api.mockResolvedValue(
      json({
        items: [
          ...items,
          { ...items[0], id: "c-8", slug: undefined },
          { ...items[3], id: "c-9", title: 5 },
        ],
        page: 1,
        totalPages: 1,
        unreadCount: 0,
      }),
    );
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toEqual({
      items,
      page: 1,
      totalPages: 1,
      unreadCount: 0,
    });
  });

  it("keeps a comment's notification whose comment id is missing or malformed, without one", async () => {
    const announcementReply = {
      ...base,
      id: "a-1",
      kind: "commentReply",
      actor,
      slug: "app-release",
      title: "The app is out",
    };
    const postReply = {
      ...base,
      id: "a-2",
      kind: "postReply",
      actor,
      topicKind: "squares",
      topicKey: "e4",
      postId: "post-1",
    };
    api.mockResolvedValue(
      json({
        items: [
          { ...announcementReply, commentId: "m-1" },
          { ...announcementReply, commentId: 5 },
          { ...postReply, commentId: "m-2" },
          { ...postReply, commentId: null },
        ],
        page: 1,
        totalPages: 1,
        unreadCount: 0,
      }),
    );
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toEqual({
      page: 1,
      totalPages: 1,
      unreadCount: 0,
      items: [
        { ...announcementReply, commentId: "m-1" },
        announcementReply,
        { ...postReply, commentId: "m-2" },
        postReply,
      ],
    });
  });

  it("reads what was done to a problem or in its comments, with the problem it opens", async () => {
    const items = [
      "problemComment",
      "problemCommentReply",
      "problemCommentLike",
      "problemLike",
      "positionEditRequest",
      "positionEditRequestAccepted",
    ].map((kind, i) => ({
      ...base,
      id: `z-${i}`,
      kind,
      actor,
      problemType: i === 0 ? "memoryPosition" : "puzzle",
      problemId: "p1",
      title: "Mate in two",
    }));
    api.mockResolvedValue(
      json({
        items: [
          ...items,
          { ...items[0], id: "z-8", problemType: "study" },
          { ...items[0], id: "z-9", problemId: undefined },
        ],
        page: 1,
        totalPages: 1,
        unreadCount: 0,
      }),
    );
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toEqual({
      items,
      page: 1,
      totalPages: 1,
      unreadCount: 0,
    });
  });

  it("draws an actor without a checked avatar with none", async () => {
    const { avatarUrl: _omitted, ...withoutAvatar } = actor;
    api.mockResolvedValue(
      json({
        items: [{ ...base, id: "n-1", kind: "follow", actor: withoutAvatar }],
        page: 1,
        totalPages: 1,
        unreadCount: 0,
      }),
    );
    const page = await fetchNotificationPage("personal", 1, "en");
    expect(page).toMatchObject({
      items: [{ actor: { ...withoutAvatar, avatarUrl: null } }],
    });
  });

  it("resolves to failed on a body without the count, a portal page, offline or a non-2xx", async () => {
    api.mockResolvedValue(json({ items: [], page: 1, totalPages: 1 }));
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toBe(
      "failed",
    );
    api.mockResolvedValue(portalPage());
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toBe(
      "failed",
    );
    api.mockResolvedValue("signedOut");
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toBe(
      "failed",
    );
    api.mockResolvedValue(json({ error: "temporarilyUnavailable" }, 503));
    await expect(fetchNotificationPage("personal", 1, "en")).resolves.toBe(
      "failed",
    );
  });
});

describe("fetchUnreadNotificationCount", () => {
  it("reads the count of both tabs together", async () => {
    api.mockResolvedValue(json({ unreadCount: 4 }));
    await expect(fetchUnreadNotificationCount()).resolves.toBe(4);
    expect(api).toHaveBeenCalledWith(
      "/notifications/unread-count?kinds=announcement,member,game,topic,chunk,problem,problemEditRequest",
    );
  });

  it("resolves to failed without one", async () => {
    api.mockResolvedValue(json({}));
    await expect(fetchUnreadNotificationCount()).resolves.toBe("failed");
    api.mockResolvedValue("offline");
    await expect(fetchUnreadNotificationCount()).resolves.toBe("failed");
  });
});

describe("markNotificationsRead", () => {
  it.each([
    [{ slug: "app-release" }, "announcement", { slug: "app-release" }],
    [
      { id: "n-2" },
      "member,game,topic,chunk,problem,problemEditRequest",
      { id: "n-2" },
    ],
    [
      { all: "personal" },
      "member,game,topic,chunk,problem,problemEditRequest",
      { all: true },
    ],
    [{ all: "announcements" }, "announcement", { all: true }],
  ] as const)(
    "posts %o to its own tab's kinds and reads the count left there",
    async (which, kinds, body) => {
      api.mockResolvedValue(json({ unreadCount: 1 }));
      await expect(markNotificationsRead(which)).resolves.toBe(1);
      expect(api).toHaveBeenCalledExactlyOnceWith(
        `/notifications/read?kinds=${kinds}`,
        { method: "POST", body },
      );
    },
  );

  it("resolves to failed on a non-2xx", async () => {
    api.mockResolvedValue(json({ error: "invalid_input" }, 400));
    await expect(markNotificationsRead({ all: "personal" })).resolves.toBe(
      "failed",
    );
  });
});
