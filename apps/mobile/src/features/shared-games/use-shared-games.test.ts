import { useEffect } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-router", () => ({
  // Focus is the mount here: the hook reads its list when it comes into view.
  useFocusEffect: (effect: () => void | (() => void)) => {
    useEffect(effect, [effect]);
  },
}));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: "en" } }),
}));
vi.mock("../../auth/use-auth", () => ({
  useAuth: () => ({
    status: "signedIn",
    account: { userId: "viewer", username: "viewer" },
  }),
}));
vi.mock("./shared-games-api", () => ({
  fetchSharedGamesPage: vi.fn(),
  fetchOwnSharedGamesPage: vi.fn(),
  fetchMemberSharedGames: vi.fn(),
}));

import {
  fetchMemberSharedGames,
  fetchSharedGamesPage,
  type SharedGameSummary,
} from "./shared-games-api";
import {
  appendSharedGames,
  notifySharedGamesChanged,
  resetSharedGamesForTests,
  useSharedGames,
  withoutSharedGame,
  withoutSharedGamesBy,
  type SharedGamesSource,
} from "./use-shared-games";

const fetchPage = vi.mocked(fetchSharedGamesPage);
const fetchMemberPage = vi.mocked(fetchMemberSharedGames);

function game(id: string, authorId: string | null): SharedGameSummary {
  return {
    id,
    title: id,
    description: null,
    createdAt: "2026-12-01T00:00:00.000Z",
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
    author: authorId
      ? { userId: authorId, username: authorId, displayName: null }
      : null,
    self: authorId === null,
    checked: true,
  };
}

const NEWEST: SharedGamesSource = { kind: "all", sort: "new" };

beforeEach(() => {
  fetchPage.mockReset();
  fetchMemberPage.mockReset();
  resetSharedGamesForTests();
});

describe("the list's edits", () => {
  it("does not list a game twice when the next page repeats one", () => {
    const listed = [game("a", "u1"), game("b", "u2")];
    expect(
      appendSharedGames(listed, [game("b", "u2"), game("c", "u3")]).map(
        (g) => g.id,
      ),
    ).toEqual(["a", "b", "c"]);
  });

  it("takes off a reported game, and every game of a blocked author", () => {
    const listed = [game("a", "u1"), game("b", "u2"), game("c", "u1")];
    expect(withoutSharedGame(listed, "b").map((g) => g.id)).toEqual(["a", "c"]);
    expect(withoutSharedGamesBy(listed, "u1").map((g) => g.id)).toEqual(["b"]);
  });

  it("never takes off the viewer's own games for a block", () => {
    const listed = [game("mine", null), game("b", "u2")];
    expect(withoutSharedGamesBy(listed, "u2").map((g) => g.id)).toEqual([
      "mine",
    ]);
  });
});

describe("useSharedGames", () => {
  it("asks for nothing while it is not enabled", () => {
    const { result } = renderHook(() => useSharedGames(NEWEST, false));
    expect(result.current.state).toEqual({ status: "loading" });
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("loads more under the first page, and reads as many pages again on a change", async () => {
    fetchPage
      .mockResolvedValueOnce({
        games: [game("a", "u1")],
        page: 1,
        hasMore: true,
      })
      .mockResolvedValueOnce({
        games: [game("b", "u2")],
        page: 2,
        hasMore: false,
      });
    const { result } = renderHook(() => useSharedGames(NEWEST, true));
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));

    act(() => result.current.loadMore());
    await waitFor(() =>
      expect(
        result.current.state.status === "loaded" &&
          result.current.state.games.map((g) => g.id),
      ).toEqual(["a", "b"]),
    );

    // A block elsewhere: both pages again, the blocked author's game gone.
    fetchPage
      .mockResolvedValueOnce({
        games: [game("a", "u1")],
        page: 1,
        hasMore: true,
      })
      .mockResolvedValueOnce({ games: [], page: 2, hasMore: false });
    act(() => notifySharedGamesChanged());
    await waitFor(() =>
      expect(
        result.current.state.status === "loaded" &&
          result.current.state.games.map((g) => g.id),
      ).toEqual(["a"]),
    );
    expect(fetchPage).toHaveBeenLastCalledWith({
      sort: "new",
      page: 2,
      locale: "en",
    });
  });

  it("keeps the games shown when a refresh fails", async () => {
    fetchPage.mockResolvedValueOnce({
      games: [game("a", "u1")],
      page: 1,
      hasMore: false,
    });
    const { result } = renderHook(() => useSharedGames(NEWEST, true));
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));

    fetchPage.mockResolvedValueOnce("failed");
    await act(() => result.current.reload());
    expect(result.current.state.status).toBe("loaded");
  });

  it("offers registration when the server asks for it", async () => {
    fetchPage.mockResolvedValueOnce("signUp");
    const { result } = renderHook(() => useSharedGames(NEWEST, true));
    await waitFor(() =>
      expect(result.current.state).toEqual({ status: "signUp" }),
    );
  });

  it("draws a list shown before in this run from its last answer at once", async () => {
    fetchPage.mockResolvedValue({
      games: [game("a", "u1")],
      page: 1,
      hasMore: false,
    });
    const first = renderHook(() => useSharedGames(NEWEST, true));
    await waitFor(() =>
      expect(first.result.current.state.status).toBe("loaded"),
    );
    first.unmount();

    const again = renderHook(() => useSharedGames(NEWEST, true));
    expect(again.result.current.state.status).toBe("loaded");
  });

  it("takes a member's games off, and forgets them, once the member may not be shown", async () => {
    const source: SharedGamesSource = { kind: "member", username: "alice" };
    fetchMemberPage.mockResolvedValueOnce({
      games: [game("a", "alice")],
      page: 1,
      hasMore: false,
    });
    const first = renderHook(() => useSharedGames(source, true));
    await waitFor(() =>
      expect(first.result.current.state.status).toBe("loaded"),
    );
    expect(fetchMemberPage).toHaveBeenCalledWith("alice", {
      page: 1,
      locale: "en",
    });

    fetchMemberPage.mockResolvedValue("notFound");
    act(() => notifySharedGamesChanged());
    await waitFor(() =>
      expect(first.result.current.state).toEqual({ status: "notFound" }),
    );
    first.unmount();

    const again = renderHook(() => useSharedGames(source, true));
    expect(again.result.current.state.status).toBe("loading");
    await waitFor(() =>
      expect(again.result.current.state.status).toBe("notFound"),
    );
  });
});
