import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("../../auth/supabase-client", () => ({
  backendConfig: null,
  supabase: null,
}));
// `errorCodeOf` stays real: whether a 403 offers registration depends on
// the code it reads out of the error body.
vi.mock("../../auth/api-client", async (original) => ({
  ...(await original<typeof import("../../auth/api-client")>()),
  callMobileApi: vi.fn(),
}));
// The browser-opening half of the module loads native modules; only the
// web's address is read here.
vi.mock("../../lib/web-pages", () => ({
  WEB_ORIGIN: "https://www.blindfold-chess.online",
}));

import { jsonResponse as json } from "../../auth/__test-support__/responses";
import { callMobileApi } from "../../auth/api-client";
import {
  asSharedGameDetail,
  asSharedGameSummary,
  engineDisplayName,
  fetchMemberSharedGames,
  fetchLikedSharedGamesPage,
  fetchOwnSharedGamesPage,
  fetchSharedGame,
  fetchSharedGamesPage,
  sharedGameWebUrl,
} from "./shared-games-api";

const api = vi.mocked(callMobileApi);

beforeEach(() => {
  api.mockReset();
});

const author = {
  userId: "u1",
  username: "knight",
  displayName: null,
  avatarUrl: "https://example.com/a.png",
};

const summary = {
  id: "g1",
  title: "My first blindfold win",
  description: "Mate in the end",
  createdAt: "2026-12-01T10:00:00.000Z",
  playerColor: "white",
  result: "win",
  engineKind: "maia",
  engineElo: 1600,
  moveCount: 41,
  setupPlies: null,
  cleanRate: 92,
  openingName: "Sicilian Defense",
  likeCount: 3,
  liked: false,
  author,
  self: false,
  checked: true,
};

describe("asSharedGameSummary", () => {
  it("keeps only the fields the app draws", () => {
    expect(
      asSharedGameSummary({
        ...summary,
        author: { ...author, email: "x@example.com" },
        editToken: "secret",
      }),
    ).toEqual(summary);
  });

  it("passes on the comments' count, and leaves it out when absent or not a count", () => {
    expect(asSharedGameSummary({ ...summary, commentCount: 4 })).toEqual({
      ...summary,
      commentCount: 4,
    });
    expect(asSharedGameSummary({ ...summary, commentCount: 0 })).toEqual({
      ...summary,
      commentCount: 0,
    });
    for (const commentCount of ["4", null, -1, 1.5]) {
      expect(asSharedGameSummary({ ...summary, commentCount })).toEqual(
        summary,
      );
    }
    expect(asSharedGameSummary(summary)).not.toHaveProperty("commentCount");
  });

  it("passes on what the board and the opening's code are drawn from, and nothing of another shape", () => {
    const drawn = {
      ...summary,
      startingFen: null,
      playSettings: { boardVisibility: "never" },
      openingEcoCode: "B20",
    };
    expect(asSharedGameSummary(drawn)).toEqual(drawn);
    expect(
      asSharedGameSummary({
        ...summary,
        startingFen: 1,
        playSettings: "never",
        openingEcoCode: null,
      }),
    ).toEqual(summary);
  });

  it("reads how many moves were set up, and none from a server that does not say", () => {
    expect(asSharedGameSummary({ ...summary, setupPlies: 20 })).toEqual({
      ...summary,
      setupPlies: 20,
    });
    for (const setupPlies of [undefined, null, 0, -2, 1.5, "20"]) {
      expect(asSharedGameSummary({ ...summary, setupPlies })).toEqual(summary);
    }
  });

  it("drops another member's game that names no author", () => {
    expect(asSharedGameSummary({ ...summary, author: null })).toBeNull();
  });

  it("takes the viewer's own game without an author, and drops one sent anyway", () => {
    expect(
      asSharedGameSummary({ ...summary, self: true, checked: false }),
    ).toEqual({ ...summary, self: true, checked: false, author: null });
  });

  it("drops a game with an unknown result or a missing field", () => {
    expect(asSharedGameSummary({ ...summary, result: "aborted" })).toBeNull();
    expect(
      asSharedGameSummary({ ...summary, likeCount: undefined }),
    ).toBeNull();
  });
});

describe("asSharedGameDetail", () => {
  const detail = {
    ...summary,
    moves: ["e4", "c5"],
    startingFen: null,
    setupPlies: 2,
    operationLogs: [{ anything: true }],
    operationTotals: { peeks: 1 },
    playSettings: null,
    playSettingsLog: null,
  };

  it("passes the records on unchecked, for the review to check", () => {
    expect(asSharedGameDetail(detail)).toEqual(detail);
  });

  it("drops a game whose moves are not a list of moves", () => {
    expect(asSharedGameDetail({ ...detail, moves: "e4 c5" })).toBeNull();
    expect(asSharedGameDetail({ ...detail, moves: ["e4", 5] })).toBeNull();
  });
});

describe("fetchSharedGamesPage", () => {
  it("asks for the order, the page and the language, and drops a malformed game", async () => {
    api.mockResolvedValue(
      json({ games: [summary, { id: "broken" }], page: 2, hasMore: true }),
    );

    await expect(
      fetchSharedGamesPage({ sort: "strong", page: 2, locale: "pt-BR" }),
    ).resolves.toEqual({ games: [summary], page: 2, hasMore: true });
    expect(api).toHaveBeenCalledWith(
      "/games/shared?sort=strong&page=2&locale=pt-BR",
    );
  });

  it("offers registration when signed out or without a username", async () => {
    api.mockResolvedValue("signedOut");
    await expect(
      fetchSharedGamesPage({ sort: "new", page: 1, locale: "en" }),
    ).resolves.toBe("signUp");

    api.mockResolvedValue(json({ error: "profileRequired" }, 403));
    await expect(
      fetchSharedGamesPage({ sort: "new", page: 1, locale: "en" }),
    ).resolves.toBe("signUp");
  });

  it("is failed for a suspended member, offline, or a body of the wrong shape", async () => {
    api.mockResolvedValue(json({ error: "banned" }, 403));
    await expect(
      fetchSharedGamesPage({ sort: "new", page: 1, locale: "en" }),
    ).resolves.toBe("failed");

    api.mockResolvedValue("offline");
    await expect(
      fetchSharedGamesPage({ sort: "new", page: 1, locale: "en" }),
    ).resolves.toBe("failed");

    api.mockResolvedValue(json({ games: [] }));
    await expect(
      fetchSharedGamesPage({ sort: "new", page: 1, locale: "en" }),
    ).resolves.toBe("failed");
  });
});

describe("fetchOwnSharedGamesPage", () => {
  it("reads the viewer's own list in the order asked for", async () => {
    api.mockResolvedValue(json({ games: [], page: 1, hasMore: false }));
    await expect(
      fetchOwnSharedGamesPage({ sort: "clean", page: 1, locale: "ja" }),
    ).resolves.toEqual({ games: [], page: 1, hasMore: false });
    expect(api).toHaveBeenCalledWith(
      "/games/shared/mine?sort=clean&page=1&locale=ja",
    );
  });
});

describe("fetchLikedSharedGamesPage", () => {
  it("reads the games the viewer liked", async () => {
    api.mockResolvedValue(json({ games: [summary], page: 1, hasMore: false }));
    await expect(
      fetchLikedSharedGamesPage({ page: 1, locale: "ja" }),
    ).resolves.toEqual({ games: [summary], page: 1, hasMore: false });
    expect(api).toHaveBeenCalledWith("/games/shared/liked?page=1&locale=ja");
  });
});

describe("fetchMemberSharedGames", () => {
  it("reads one member's list, their name escaped in the path", async () => {
    api.mockResolvedValue(json({ games: [summary], page: 2, hasMore: false }));
    await expect(
      fetchMemberSharedGames("a b", { page: 2, locale: "ja" }),
    ).resolves.toEqual({ games: [summary], page: 2, hasMore: false });
    expect(api).toHaveBeenCalledWith("/members/a%20b/games?page=2&locale=ja");
  });

  it("tells a member the viewer may not be shown from a server without the route", async () => {
    const params = { page: 1, locale: "en" };
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    await expect(fetchMemberSharedGames("knight", params)).resolves.toBe(
      "notFound",
    );

    api.mockResolvedValue(new Response("<html></html>", { status: 404 }));
    await expect(fetchMemberSharedGames("knight", params)).resolves.toBe(
      "failed",
    );
  });
});

describe("fetchSharedGame", () => {
  it("tells a game the server will not show apart from a failure", async () => {
    api.mockResolvedValue(json({ error: "notFound" }, 404));
    await expect(fetchSharedGame("g 1", "en")).resolves.toBe("notFound");
    expect(api).toHaveBeenCalledWith("/games/shared/g%201?locale=en");

    api.mockResolvedValue(json({ error: "serverError" }, 500));
    await expect(fetchSharedGame("g1", "en")).resolves.toBe("failed");
  });
});

describe("sharedGameWebUrl", () => {
  it("is the game's page on the web, in the app's language", () => {
    expect(sharedGameWebUrl("g 1", "ja")).toBe(
      "https://www.blindfold-chess.online/ja/games/shared/g%201",
    );
  });
});

describe("engineDisplayName", () => {
  it("names both engines a published game may have, and shows another as sent", () => {
    expect(engineDisplayName("stockfish")).toBe("Stockfish");
    expect(engineDisplayName("maia")).toBe("Maia");
    expect(engineDisplayName("leela")).toBe("leela");
  });
});
