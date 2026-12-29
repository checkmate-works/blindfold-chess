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
  fetchLikedSharedGamesPage: vi.fn(),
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

type Answer = Awaited<ReturnType<typeof fetchSharedGamesPage>>;

const pageOf = (page: number, ids: string[], hasMore: boolean): Answer => ({
  games: ids.map((id) => game(id, "u1")),
  page,
  hasMore,
});

/** The next request's answer, given when the test chooses to. */
function answerLater(): (answer: Answer) => Promise<void> {
  let resolve: (answer: Answer) => void = () => undefined;
  fetchPage.mockReturnValueOnce(new Promise<Answer>((r) => (resolve = r)));
  return (answer) => act(async () => resolve(answer));
}

const NEWEST: SharedGamesSource = { kind: "all", sort: "new" };

beforeEach(() => {
  fetchPage.mockReset();
  fetchMemberPage.mockReset();
  resetSharedGamesForTests();
});

describe("appendSharedGames", () => {
  it("does not list a game twice when the next page repeats one", () => {
    const listed = [game("a", "u1"), game("b", "u2")];
    expect(
      appendSharedGames(listed, [game("b", "u2"), game("c", "u3")]).map(
        (g) => g.id,
      ),
    ).toEqual(["a", "b", "c"]);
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

describe("useSharedGames, when reads overlap", () => {
  /** The newest games with "a" listed and more to load. */
  async function renderFirstPage() {
    const answerFirst = answerLater();
    const { result } = renderHook(() => useSharedGames(NEWEST, true));
    await answerFirst(pageOf(1, ["a"], true));
    return result;
  }
  const idsOf = (result: Awaited<ReturnType<typeof renderFirstPage>>) => {
    const { state } = result.current;
    return state.status === "loaded"
      ? state.games.map((g) => g.id)
      : state.status;
  };

  it("draws only the later of two refreshes, whichever answers last", async () => {
    const result = await renderFirstPage();
    const answerEarlier = answerLater();
    const answerLatest = answerLater();
    act(() => notifySharedGamesChanged());
    act(() => notifySharedGamesChanged());

    await answerLatest(pageOf(1, ["new"], true));
    await answerEarlier(pageOf(1, ["old"], true));
    expect(idsOf(result)).toEqual(["new"]);
  });

  it("drops a next page asked for before a refresh, and offers it again", async () => {
    const result = await renderFirstPage();
    const answerMore = answerLater();
    act(() => result.current.loadMore());
    // The author of "blocked" is blocked while that page is on its way.
    const answerRefresh = answerLater();
    act(() => notifySharedGamesChanged());
    await answerRefresh(pageOf(1, ["a"], true));
    await answerMore(pageOf(2, ["blocked"], false));
    expect(idsOf(result)).toEqual(["a"]);
    expect(result.current.state).toMatchObject({ more: "idle", hasMore: true });

    const answerAgain = answerLater();
    act(() => result.current.loadMore());
    await answerAgain(pageOf(2, ["b"], false));
    expect(idsOf(result)).toEqual(["a", "b"]);
  });

  it("keeps the games of a refresh when an earlier next page says the member may not be shown", async () => {
    const result = await renderFirstPage();
    const answerMore = answerLater();
    act(() => result.current.loadMore());
    const answerRefresh = answerLater();
    act(() => notifySharedGamesChanged());
    await answerRefresh(pageOf(1, ["a"], true));
    await answerMore("notFound");
    expect(idsOf(result)).toEqual(["a"]);
  });

  it("offers the next page again when the refresh that overtook it fails", async () => {
    const result = await renderFirstPage();
    const answerMore = answerLater();
    act(() => result.current.loadMore());
    const answerRefresh = answerLater();
    act(() => notifySharedGamesChanged());
    await answerRefresh("failed");
    await answerMore(pageOf(2, ["b"], false));
    expect(idsOf(result)).toEqual(["a"]);
    expect(result.current.state).toMatchObject({ more: "idle", hasMore: true });
  });

  it("reads a page added during a refresh as well, instead of cutting it off", async () => {
    const result = await renderFirstPage();
    const answerRefresh = answerLater();
    act(() => notifySharedGamesChanged());
    const answerMore = answerLater();
    act(() => result.current.loadMore());
    await answerMore(pageOf(2, ["b"], false));
    expect(idsOf(result)).toEqual(["a", "b"]);

    const answerRefreshSecond = answerLater();
    await answerRefresh(pageOf(1, ["a"], true));
    await answerRefreshSecond(pageOf(2, ["b"], false));
    expect(idsOf(result)).toEqual(["a", "b"]);
  });

  it("adds a page asked for during a refresh that answered first", async () => {
    const result = await renderFirstPage();
    const answerRefresh = answerLater();
    act(() => notifySharedGamesChanged());
    const answerMore = answerLater();
    act(() => result.current.loadMore());
    await answerRefresh(pageOf(1, ["n"], true));
    await answerMore(pageOf(2, ["a", "b"], false));
    expect(idsOf(result)).toEqual(["n", "a", "b"]);
    expect(result.current.state).toMatchObject({
      more: "idle",
      hasMore: false,
    });
  });

  it("does not add a page that no longer follows a list the refresh made shorter", async () => {
    const result = await renderFirstPage();
    const answerSecond = answerLater();
    act(() => result.current.loadMore());
    await answerSecond(pageOf(2, ["b"], true));

    const answerRefresh = answerLater();
    act(() => notifySharedGamesChanged());
    const answerThird = answerLater();
    act(() => result.current.loadMore());
    const answerRefreshSecond = answerLater();
    await answerRefresh(pageOf(1, ["a"], true));
    // The refresh ends at its first page; page 3 would leave a gap.
    await answerRefreshSecond("failed");
    await answerThird(pageOf(3, ["c"], false));
    expect(idsOf(result)).toEqual(["a"]);
    expect(result.current.state).toMatchObject({ more: "idle", hasMore: true });
  });

  it("keeps a like made while a refresh was under way", async () => {
    fetchPage.mockResolvedValueOnce(pageOf(1, ["a", "b"], false));
    const { result } = renderHook(() => useSharedGames(NEWEST, true));
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));

    const answer = answerLater();
    act(() => notifySharedGamesChanged());
    act(() => result.current.setLike("a", true, 1));
    const likes = () =>
      result.current.state.status === "loaded" &&
      result.current.state.games.map((g) => [g.liked, g.likeCount]);
    const expected = [
      [true, 1],
      [false, 0],
    ];
    expect(likes()).toEqual(expected);

    await answer(pageOf(1, ["a", "b"], false));
    expect(likes()).toEqual(expected);
  });
});
