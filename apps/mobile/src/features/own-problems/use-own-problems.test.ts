import { useEffect } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    useEffect(effect, [effect]),
}));
vi.mock("./own-problems-api", () => ({ fetchOwnProblems: vi.fn() }));

import { fetchOwnProblems, type OwnProblemsPage } from "./own-problems-api";
import { useOwnProblems, type OwnProblemsState } from "./use-own-problems";

const fetchPage = vi.mocked(fetchOwnProblems);

const pageOf = (
  page: number,
  ids: string[],
  hasMore: boolean,
): OwnProblemsPage => ({
  page,
  hasMore,
  problems: ids.map((id) => ({
    id,
    title: id,
    fen: "",
    createdAt: "",
    likeCount: 0,
    commentCount: 0,
  })),
});
const idsOf = (state: OwnProblemsState) =>
  state.status === "loaded" ? state.problems.map((p) => p.id) : state.status;

beforeEach(() => {
  fetchPage.mockReset();
});

describe("useOwnProblems", () => {
  it("adds the next page, listing a problem that moved onto it once", async () => {
    fetchPage.mockResolvedValueOnce(pageOf(1, ["a", "b"], true));
    const { result } = renderHook(() => useOwnProblems("puzzle"));
    await waitFor(() =>
      expect(idsOf(result.current.state)).toEqual(["a", "b"]),
    );

    fetchPage.mockResolvedValueOnce(pageOf(2, ["b", "c"], false));
    await act(() => result.current.loadMore());
    expect(idsOf(result.current.state)).toEqual(["a", "b", "c"]);
  });

  it("reads again as many pages as it shows", async () => {
    fetchPage.mockImplementation(async (_kind, page) =>
      page === 1 ? pageOf(1, ["a"], true) : pageOf(2, ["b"], true),
    );
    const { result } = renderHook(() => useOwnProblems("puzzle"));
    await waitFor(() => expect(idsOf(result.current.state)).toEqual(["a"]));
    await act(() => result.current.loadMore());
    await act(() => result.current.reload());
    expect(idsOf(result.current.state)).toEqual(["a", "b"]);
  });

  it("keeps the list when a refresh fails, and fails only with nothing to show", async () => {
    fetchPage.mockResolvedValueOnce("failed");
    const { result } = renderHook(() => useOwnProblems("puzzle"));
    await waitFor(() => expect(result.current.state.status).toBe("failed"));

    fetchPage.mockResolvedValueOnce(pageOf(1, ["a"], false));
    await act(() => result.current.reload());
    fetchPage.mockResolvedValueOnce("failed");
    await act(() => result.current.reload());
    expect(idsOf(result.current.state)).toEqual(["a"]);
  });

  it("drops a Load more that a refresh overtook", async () => {
    fetchPage.mockResolvedValueOnce(pageOf(1, ["a"], true));
    const { result } = renderHook(() => useOwnProblems("puzzle"));
    await waitFor(() => expect(idsOf(result.current.state)).toEqual(["a"]));

    let answer: (page: OwnProblemsPage) => void = () => undefined;
    fetchPage.mockReturnValueOnce(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    let more: Promise<void> = Promise.resolve();
    act(() => {
      more = result.current.loadMore();
    });
    fetchPage.mockResolvedValueOnce(pageOf(1, ["new"], false));
    await act(() => result.current.reload());
    await act(async () => {
      answer(pageOf(2, ["b"], false));
      await more;
    });
    expect(idsOf(result.current.state)).toEqual(["new"]);
  });
});
