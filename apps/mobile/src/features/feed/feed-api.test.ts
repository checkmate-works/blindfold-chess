import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
vi.mock("../../lib/web-pages", () => ({ WEB_ORIGIN: "https://example.com" }));
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));

import {
  jsonResponse as json,
  captivePortalResponse as portalPage,
} from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import { fetchFeedPage, likeFeedItem } from "./feed-api";

const api = vi.mocked(callMobileApi);

const ALICE = {
  userId: "u2",
  username: "alice",
  displayName: "Alice",
  avatarUrl: null,
};
const FEN = "8/8/8/8/8/8/8/K6k w - - 0 1";
const AT = "2026-12-20T00:00:00.000Z";

const base = (id: string) => ({ id, createdAt: AT, actor: ALICE, self: false });

const POST = {
  ...base("f1"),
  kind: "topicPost",
  post: {
    id: "p1",
    body: "The centre.",
    createdAt: AT,
    edited: false,
    author: ALICE,
    self: false,
    likeCount: 2,
    liked: true,
    topicKind: "squares",
    topicKey: "e4",
    topicName: null,
    replyCount: 0,
    replyPermission: "everyone",
  },
};
const GAME = {
  ...base("f2"),
  kind: "sharedGame",
  game: {
    id: "g1",
    title: "Queen sac",
    description: null,
    createdAt: AT,
    playerColor: "white",
    result: "win",
    engineKind: "stockfish",
    engineElo: 1500,
    moveCount: 20,
    setupPlies: null,
    cleanRate: null,
    openingName: null,
    likeCount: 0,
    liked: false,
    author: ALICE,
    self: false,
    checked: true,
  },
};
const CHUNK = {
  ...base("f3"),
  kind: "chunk",
  event: "created",
  chunk: {
    id: "c1",
    slug: "castled-king",
    title: "Castled king",
    description: null,
    representativeFen: FEN,
    annotations: null,
    status: "draft",
    createdAt: AT,
    likeCount: 0,
    liked: false,
    author: ALICE,
    self: false,
    checked: true,
  },
};
const PROBLEM = {
  ...base("f4"),
  kind: "problem",
  problemType: "puzzle",
  problem: { id: "z1", title: "Mate in two", fen: FEN },
};
const ARTICLE = {
  ...base("f5"),
  kind: "article",
  article: {
    slug: "my-openings",
    title: "My openings",
    excerpt: null,
    publishedAt: AT,
    self: false,
    checked: true,
  },
};
const RANK = {
  ...base("f6"),
  kind: "rankUpdate",
  module: "square_colors",
  leaderboardKey: "default",
  rank: 2,
  previousRank: null,
  liked: false,
  likeCount: 1,
};
const JOINED = {
  ...base("f7"),
  kind: "memberJoined",
  liked: true,
  likeCount: 3,
};

function answer(items: unknown[]) {
  api.mockResolvedValueOnce(json({ items, page: 1, hasMore: true }));
}

async function readIds(items: unknown[]): Promise<string[]> {
  answer(items);
  const page = await fetchFeedPage(1, "en");
  if (typeof page === "string") throw new Error(page);
  return page.items.map((item) => item.id);
}

beforeEach(() => {
  api.mockReset();
});

describe("fetchFeedPage", () => {
  it("reads all seven kinds of item, for the page and the language asked for", async () => {
    const all = [POST, GAME, CHUNK, PROBLEM, ARTICLE, RANK, JOINED];
    answer(all);
    const page = await fetchFeedPage(1, "pt-BR");
    expect(page).toMatchObject({ page: 1, hasMore: true });
    expect(typeof page !== "string" && page.items.map((i) => i.kind)).toEqual(
      all.map((item) => item.kind),
    );
    expect(api).toHaveBeenCalledExactlyOnceWith("/feed?page=1&locale=pt-BR");
  });

  it.each<[string, unknown]>([
    ["of a kind it does not know", { ...JOINED, kind: "somethingNew" }],
    [
      "about a practice this build does not have",
      { ...RANK, module: "not_a_practice" },
    ],
    ["whose content is not of its shape", { ...GAME, game: { id: "g1" } }],
    ["with no content at all", { ...POST, post: undefined }],
    ["about a chunk with an unknown event", { ...CHUNK, event: "renamed" }],
    ["about an unknown type of problem", { ...PROBLEM, problemType: "study" }],
    [
      "about an article without a title",
      { ...ARTICLE, article: { slug: "a" } },
    ],
    ["without its like", { ...JOINED, likeCount: undefined }],
    ["of another member it does not name", { ...JOINED, actor: null }],
    ["that is not an object", null],
  ])("drops only the item %s", async (_, broken) => {
    expect(await readIds([JOINED, broken, RANK])).toEqual(["f7", "f6"]);
  });

  it("reads what the timeline adds to each content's summary", async () => {
    const playSettings = {
      boardVisibility: "never",
      showOwnPieces: true,
      showOpponentPieces: true,
      pieceShapeMode: "normal",
      pieceColors: "normal",
      pawnHideMode: "none",
    };
    answer([
      { ...POST, post: { ...POST.post, openingFen: FEN } },
      { ...GAME, game: { ...GAME.game, finalFen: FEN, playSettings } },
      { ...CHUNK, chunk: { ...CHUNK.chunk, commentCount: 4 } },
      {
        ...PROBLEM,
        problem: {
          ...PROBLEM.problem,
          liked: true,
          likeCount: 2,
          commentCount: 1,
        },
      },
    ]);
    expect(await fetchFeedPage(1, "en")).toMatchObject({
      items: [
        { openingFen: FEN },
        { finalFen: FEN, playSettings },
        { commentCount: 4 },
        { problem: { like: { liked: true, likeCount: 2 }, commentCount: 1 } },
      ],
    });
  });

  it("keeps an item without those, as an older server sends it, or with one it cannot read", async () => {
    answer([
      {
        ...GAME,
        game: {
          ...GAME.game,
          finalFen: null,
          playSettings: { boardVisibility: "x" },
        },
      },
      { ...CHUNK, chunk: { ...CHUNK.chunk, commentCount: "4" } },
      PROBLEM,
    ]);
    const page = await fetchFeedPage(1, "en");
    if (typeof page === "string") throw new Error(page);
    const [game, chunk, problem] = page.items;
    expect(game).not.toHaveProperty("finalFen");
    expect(game).not.toHaveProperty("playSettings");
    expect(chunk).not.toHaveProperty("commentCount");
    expect(problem).toEqual(PROBLEM);
  });

  it("keeps the viewer's own item that has no actor", async () => {
    answer([{ ...JOINED, self: true, actor: null }]);
    expect(await fetchFeedPage(1, "en")).toMatchObject({
      items: [{ id: "f7", self: true, actor: null }],
    });
  });

  it("carries over no field of a member but those the app draws", async () => {
    answer([{ ...JOINED, email: "x", actor: { ...ALICE, email: "x" } }]);
    expect(await fetchFeedPage(1, "en")).toEqual({
      items: [JOINED],
      page: 1,
      hasMore: true,
    });
  });

  it.each([401, 403])("answers signUp to a %i", async (status) => {
    api.mockResolvedValueOnce(json({ error: "banned" }, status));
    expect(await fetchFeedPage(1, "en")).toBe("signUp");
  });

  it("answers signUp without a session", async () => {
    api.mockResolvedValueOnce("signedOut");
    expect(await fetchFeedPage(1, "en")).toBe("signUp");
  });

  it("answers failed offline, to a server error and to a body that is not a page", async () => {
    api.mockResolvedValueOnce("offline");
    expect(await fetchFeedPage(1, "en")).toBe("failed");
    api.mockResolvedValueOnce(json({ error: "serverError" }, 500));
    expect(await fetchFeedPage(1, "en")).toBe("failed");
    api.mockResolvedValueOnce(json({ items: [], page: 1 }));
    expect(await fetchFeedPage(1, "en")).toBe("failed");
    api.mockResolvedValueOnce(portalPage());
    expect(await fetchFeedPage(1, "en")).toBe("failed");
  });
});

describe("likeFeedItem", () => {
  it.each([
    [true, "POST"],
    [false, "DELETE"],
  ] as const)("sends the way it is told (liked: %s)", async (liked, method) => {
    api.mockResolvedValueOnce(json({ liked, likeCount: 4 }));
    expect(await likeFeedItem("f/6", liked)).toEqual({ liked, likeCount: 4 });
    expect(api).toHaveBeenCalledExactlyOnceWith("/feed/f%2F6/like", { method });
  });
});
