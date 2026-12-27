import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// `failureCodeOf` stays real: a refused post resolves to the code it reads
// out of the error body.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  asTopicPost,
  createTopicPost,
  deleteTopicPost,
  editTopicPost,
  fetchOpenings,
  fetchTopicPost,
  fetchTopicPosts,
  isOpeningList,
  isSquareName,
  likeTopicPost,
  postThreadTopic,
  topicPostErrorKey,
} from "./topics-api";

const api = vi.mocked(callMobileApi);

const AUTHOR = {
  userId: "u2",
  username: "alice",
  displayName: "Alice",
  avatarUrl: null,
};

const POST = {
  id: "p1",
  body: "The centre. https://example.test",
  createdAt: "2026-12-18T09:00:00.000Z",
  edited: false,
  author: AUTHOR,
  self: false,
  likeCount: 2,
  liked: true,
  topicKind: "squares",
  topicKey: "e4",
  topicName: null,
  replyCount: 3,
  replyPermission: "followers",
};

/** What the app keeps of `POST`. */
const READ = { ...POST, checked: true };

const OPENING = {
  slug: "sicilian-defense",
  name: "Sicilian Defense",
  ecoCode: "B20",
  category: "semi-open",
  pgn: "1. e4 c5",
  fen: "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq c6 0 2",
  firstMoveSquare: "e4",
  parentSlug: null,
};

beforeEach(() => {
  api.mockReset();
});

describe("asTopicPost", () => {
  it("rebuilds a post from the fields the app draws", () => {
    expect(asTopicPost({ ...POST, email: "a@example.test" })).toEqual(READ);
  });

  it("keeps an opening's rating only where it is 1 to 5", () => {
    const opening = {
      ...POST,
      topicKind: "openings",
      topicKey: "sicilian-defense",
      topicName: "Sicilian Defense",
    };
    expect(
      asTopicPost({ ...opening, rating: { preference: 4, proficiency: null } })
        ?.rating,
    ).toEqual({ preference: 4, proficiency: null });
    expect(
      asTopicPost({ ...opening, rating: { preference: 9, proficiency: "3" } })
        ?.rating,
    ).toBeUndefined();
  });

  it("drops a post of a topic this version does not show, or without an author to name", () => {
    expect(asTopicPost({ ...POST, topicKind: "chunks" })).toBeNull();
    expect(asTopicPost({ ...POST, author: null })).toBeNull();
    expect(asTopicPost({ ...POST, topicKey: 4 })).toBeNull();
  });

  it("reads the viewer's own unchecked post without an author", () => {
    expect(
      asTopicPost({ ...POST, self: true, author: AUTHOR, checked: false }),
    ).toMatchObject({ self: true, author: null, checked: false });
  });

  it("reads an unknown reply setting as everyone", () => {
    expect(
      asTopicPost({ ...POST, replyPermission: "friends" })?.replyPermission,
    ).toBe("everyone");
  });
});

describe("fetchTopicPosts", () => {
  it("reads a topic's page in its order and language", async () => {
    api.mockResolvedValue(
      json({
        posts: [POST, { id: "broken" }],
        page: 2,
        hasMore: true,
        canPost: false,
      }),
    );
    await expect(
      fetchTopicPosts(
        {
          kind: "topic",
          topicKind: "squares",
          topicKey: "e4",
          sort: "popular",
        },
        2,
        "pt-BR",
      ),
    ).resolves.toEqual({
      posts: [READ],
      page: 2,
      hasMore: true,
      canPost: false,
    });
    expect(api).toHaveBeenCalledWith(
      "/topics/squares/e4/posts?page=2&locale=pt-BR&sort=popular",
    );
  });

  it("reads the newest, a member's and the liked posts from their own routes", async () => {
    api.mockImplementation(async () =>
      json({ posts: [], page: 1, hasMore: false }),
    );
    await fetchTopicPosts({ kind: "recent" }, 1, "en");
    await fetchTopicPosts({ kind: "member", username: "a b" }, 1, "en");
    await expect(fetchTopicPosts({ kind: "liked" }, 1, "en")).resolves.toEqual({
      posts: [],
      page: 1,
      hasMore: false,
      canPost: true,
    });
    expect(api.mock.calls.map(([path]) => path)).toEqual([
      "/topics/posts?page=1&locale=en",
      "/members/a%20b/posts?page=1&locale=en",
      "/topics/posts/liked?page=1&locale=en",
    ]);
  });

  it("tells a refused viewer, a missing topic and a failure apart", async () => {
    const source = { kind: "recent" } as const;
    api.mockResolvedValue("signedOut");
    await expect(fetchTopicPosts(source, 1, "en")).resolves.toBe("signUp");
    api.mockResolvedValue(json({ error: "profileRequired" }, 403));
    await expect(fetchTopicPosts(source, 1, "en")).resolves.toBe("signUp");
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    await expect(fetchTopicPosts(source, 1, "en")).resolves.toBe("notFound");
    api.mockResolvedValue("offline");
    await expect(fetchTopicPosts(source, 1, "en")).resolves.toBe("failed");
    api.mockResolvedValue(json({ posts: "none" }));
    await expect(fetchTopicPosts(source, 1, "en")).resolves.toBe("failed");
  });
});

describe("fetchTopicPost", () => {
  it("reads the post and whether the viewer may reply", async () => {
    api.mockResolvedValue(json({ post: POST, canReply: false }));
    await expect(fetchTopicPost("squares", "e4", "p1", "ja")).resolves.toEqual({
      post: READ,
      canReply: false,
    });
    expect(api).toHaveBeenCalledWith("/topics/squares/e4/posts/p1?locale=ja");
  });

  it("reads a 404 as not found and a malformed post as a failure", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    await expect(fetchTopicPost("squares", "e4", "p1", "ja")).resolves.toBe(
      "notFound",
    );
    api.mockResolvedValue(json({ post: { id: "p1" }, canReply: true }));
    await expect(fetchTopicPost("squares", "e4", "p1", "ja")).resolves.toBe(
      "failed",
    );
  });
});

describe("writing a post", () => {
  const ref = {
    topicKind: "openings",
    topicKey: "sicilian-defense",
    id: "p1",
  } as const;

  it("creates one under the topic and resolves to its id", async () => {
    api.mockResolvedValue(json({ id: "p9" }, 201));
    const request = {
      body: "",
      replyPermission: "nobody",
      rating: { preference: 5, proficiency: null },
    } as const;
    await expect(
      createTopicPost("openings", "sicilian-defense", "en", request),
    ).resolves.toEqual({ id: "p9" });
    expect(api).toHaveBeenCalledWith(
      "/topics/openings/sicilian-defense/posts?locale=en",
      { method: "POST", body: request },
    );
  });

  it("passes on the server's refusal", async () => {
    api.mockResolvedValue(json({ error: "contentOrRatingRequired" }, 422));
    await expect(
      createTopicPost("openings", "sicilian-defense", "en", {
        body: "",
        replyPermission: "everyone",
      }),
    ).resolves.toEqual({ error: "contentOrRatingRequired" });
  });

  it("edits the text only", async () => {
    api.mockResolvedValue(json({ success: true }));
    await expect(editTopicPost(ref, "New text")).resolves.toEqual({ ok: true });
    expect(api).toHaveBeenCalledWith(
      "/topics/openings/sicilian-defense/posts/p1",
      { method: "PATCH", body: { body: "New text" } },
    );
  });

  it("counts a post already gone as deleted", async () => {
    api.mockResolvedValue(json({ error: "commentNotFound" }, 404));
    await expect(deleteTopicPost(ref)).resolves.toEqual({ ok: true });
    api.mockResolvedValue("offline");
    await expect(deleteTopicPost(ref)).resolves.toEqual({ error: "offline" });
  });

  it("likes with POST and unlikes with DELETE", async () => {
    api.mockImplementation(async () => json({ liked: true, likeCount: 1 }));
    await likeTopicPost(ref, true);
    await likeTopicPost(ref, false);
    expect(api.mock.calls).toEqual([
      ["/topics/openings/sicilian-defense/posts/p1/like", { method: "POST" }],
      ["/topics/openings/sicilian-defense/posts/p1/like", { method: "DELETE" }],
    ]);
  });
});

describe("postThreadTopic", () => {
  it("names the post's replies as a topic of comments", () => {
    expect(
      postThreadTopic(
        { topicKind: "squares", topicKey: "e4", id: "p 1" },
        "pt-BR",
      ),
    ).toEqual({
      path: "/topics/squares/e4/posts/p%201/comments",
      query: "locale=pt-BR",
    });
  });
});

describe("fetchOpenings", () => {
  it("reads the list without a token and drops a malformed opening", async () => {
    api.mockResolvedValue(
      json({ openings: [OPENING, { ...OPENING, category: "gambits" }] }),
    );
    await expect(fetchOpenings("ja")).resolves.toEqual([OPENING]);
    expect(api).toHaveBeenCalledWith("/topics/openings?locale=ja", {
      anonymous: true,
    });
  });

  it("fails on no answer or no list", async () => {
    api.mockResolvedValue("offline");
    await expect(fetchOpenings("ja")).resolves.toBe("failed");
    api.mockResolvedValue(json({}));
    await expect(fetchOpenings("ja")).resolves.toBe("failed");
  });

  it("checks a stored copy", () => {
    expect(isOpeningList([OPENING])).toBe(true);
    expect(isOpeningList([{ ...OPENING, fen: null }])).toBe(false);
    expect(isOpeningList({})).toBe(false);
  });
});

describe("topicPostErrorKey", () => {
  it("has words for the refusals a member can act on, and one line for the rest", () => {
    expect(topicPostErrorKey("contentOrRatingRequired")).toBe(
      "topics.errors.contentOrRatingRequired",
    );
    expect(topicPostErrorKey("termsVersionMismatch")).toBe(
      "topics.errors.termsAcceptanceRequired",
    );
    expect(topicPostErrorKey("banned")).toBe("topics.errors.generic");
  });
});

describe("isSquareName", () => {
  it("accepts a1 to h8 only", () => {
    expect(isSquareName("e4")).toBe(true);
    expect(isSquareName("i4")).toBe(false);
    expect(isSquareName("e9")).toBe(false);
    expect(isSquareName("E4")).toBe(false);
  });
});
