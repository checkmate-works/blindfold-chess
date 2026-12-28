import { useEffect } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("expo-router", () => ({
  useFocusEffect: (effect: () => void | (() => void)) =>
    useEffect(effect, [effect]),
}));

import {
  usePagedProblems,
  type FetchProblemsPage,
  type PagedProblemsState,
} from "./use-paged-problems";

type Problem = { id: string };
type Page = Exclude<Awaited<ReturnType<FetchProblemsPage<Problem>>>, "failed">;

const fetchPage = vi.fn<FetchProblemsPage<Problem>>();

const pageOf = (page: number, ids: string[], hasMore: boolean): Page => ({
  page,
  hasMore,
  problems: ids.map((id) => ({ id })),
});
const idsOf = (state: PagedProblemsState<Problem>) =>
  state.status === "loaded" ? state.problems.map((p) => p.id) : state.status;

beforeEach(() => {
  fetchPage.mockReset();
});

describe("usePagedProblems", () => {
  it("asks for nothing while disabled, and keeps what it read", async () => {
    fetchPage.mockResolvedValue(pageOf(1, ["a"], false));
    const { result, rerender } = renderHook(
      ({ enabled }) => usePagedProblems(fetchPage, enabled),
      { initialProps: { enabled: false } },
    );
    expect(fetchPage).not.toHaveBeenCalled();

    rerender({ enabled: true });
    await waitFor(() => expect(idsOf(result.current.state)).toEqual(["a"]));
    rerender({ enabled: false });
    expect(idsOf(result.current.state)).toEqual(["a"]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("adds the next page, listing a problem that moved onto it once", async () => {
    fetchPage.mockResolvedValueOnce(pageOf(1, ["a", "b"], true));
    const { result } = renderHook(() => usePagedProblems(fetchPage));
    await waitFor(() =>
      expect(idsOf(result.current.state)).toEqual(["a", "b"]),
    );

    fetchPage.mockResolvedValueOnce(pageOf(2, ["b", "c"], false));
    await act(() => result.current.loadMore());
    expect(idsOf(result.current.state)).toEqual(["a", "b", "c"]);
  });

  it("reads again as many pages as it shows", async () => {
    fetchPage.mockImplementation(async (page) =>
      page === 1 ? pageOf(1, ["a"], true) : pageOf(2, ["b"], true),
    );
    const { result } = renderHook(() => usePagedProblems(fetchPage));
    await waitFor(() => expect(idsOf(result.current.state)).toEqual(["a"]));
    await act(() => result.current.loadMore());
    await act(() => result.current.reload());
    expect(idsOf(result.current.state)).toEqual(["a", "b"]);
  });

  it("keeps the list when a refresh fails, and fails only with nothing to show", async () => {
    fetchPage.mockResolvedValueOnce("failed");
    const { result } = renderHook(() => usePagedProblems(fetchPage));
    await waitFor(() => expect(result.current.state.status).toBe("failed"));

    fetchPage.mockResolvedValueOnce(pageOf(1, ["a"], false));
    await act(() => result.current.reload());
    fetchPage.mockResolvedValueOnce("failed");
    await act(() => result.current.reload());
    expect(idsOf(result.current.state)).toEqual(["a"]);
  });

  it("drops a Load more that a refresh overtook", async () => {
    fetchPage.mockResolvedValueOnce(pageOf(1, ["a"], true));
    const { result } = renderHook(() => usePagedProblems(fetchPage));
    await waitFor(() => expect(idsOf(result.current.state)).toEqual(["a"]));

    let answer: (page: Page) => void = () => undefined;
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

  it("changes one row in place, and keeps the change under a page that was being read", async () => {
    type Liked = Problem & { liked?: boolean };
    const fetchLiked = fetchPage as unknown as FetchProblemsPage<Liked>;
    fetchPage.mockResolvedValueOnce(pageOf(1, ["a", "b"], true));
    const { result } = renderHook(() => usePagedProblems<Liked>(fetchLiked));
    await waitFor(() => expect(result.current.state.status).toBe("loaded"));

    let answer: (page: Page) => void = () => undefined;
    fetchPage.mockReturnValueOnce(
      new Promise<Page>((resolve) => {
        answer = resolve;
      }),
    );
    let more: Promise<void> = Promise.resolve();
    act(() => {
      more = result.current.loadMore();
      result.current.updateRow("a", { liked: true });
      result.current.updateRow("unlisted", { liked: true });
    });
    await act(async () => {
      answer(pageOf(2, ["c"], false));
      await more;
    });

    expect(result.current.state).toMatchObject({
      status: "loaded",
      problems: [{ id: "a", liked: true }, { id: "b" }, { id: "c" }],
    });
  });
});
