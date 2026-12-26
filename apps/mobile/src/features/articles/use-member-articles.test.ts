import { useEffect } from "react";
import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const focus = vi.hoisted(() => ({
  leave: () => undefined as void,
  back: () => undefined as void,
}));
vi.mock("expo-router", () => ({
  // Focused from the mount. The screen stays mounted while another one is
  // over it: `focus.leave()` opens that one, `focus.back()` closes it.
  useFocusEffect: (effect: () => void | (() => void)) => {
    useEffect(() => {
      let blur = effect();
      focus.leave = () => {
        blur?.();
        blur = undefined;
      };
      focus.back = () => {
        blur = effect();
      };
      return () => blur?.();
    }, [effect]);
  },
}));
vi.mock("./articles-api", () => ({ fetchMemberArticlesPage: vi.fn() }));

import {
  fetchMemberArticlesPage,
  type MemberArticlesPage,
} from "./articles-api";
import { useMemberArticles } from "./use-member-articles";

const fetchPage = vi.mocked(fetchMemberArticlesPage);

type Answer = Awaited<ReturnType<typeof fetchMemberArticlesPage>>;

function page(
  number: number,
  slugs: string[],
  hasMore: boolean,
): MemberArticlesPage {
  return {
    articles: slugs.map((slug) => ({
      slug,
      title: slug,
      excerpt: null,
      publishedAt: "2026-12-01T00:00:00.000Z",
      self: false,
      checked: true,
    })),
    page: number,
    hasMore,
  };
}

/** The next request's answer, given when the test chooses to. */
function answerLater(): (answer: Answer) => Promise<void> {
  let resolve: (answer: Answer) => void = () => undefined;
  fetchPage.mockReturnValueOnce(new Promise<Answer>((r) => (resolve = r)));
  return (answer) => act(async () => resolve(answer));
}

async function renderArticles() {
  const answerFirst = answerLater();
  const { result } = renderHook(() => useMemberArticles("alice", true));
  await answerFirst(page(1, ["a"], true));
  return result;
}
type Rendered = Awaited<ReturnType<typeof renderArticles>>;

const slugsOf = (result: Rendered) => {
  const { state } = result.current;
  return state.status === "loaded"
    ? state.articles.map((article) => article.slug)
    : state.status;
};

beforeEach(() => {
  fetchPage.mockReset();
});

describe("useMemberArticles", () => {
  it("adds the next page under the list", async () => {
    const result = await renderArticles();
    const answerMore = answerLater();
    act(() => result.current.loadMore());
    expect(result.current.loadingMore).toBe(true);
    await answerMore(page(2, ["a", "b"], false));
    expect(slugsOf(result)).toEqual(["a", "b"]);
    expect(result.current.loadingMore).toBe(false);
  });

  it("offers more again after the screen was left while a page was on its way", async () => {
    const result = await renderArticles();
    const answerLeft = answerLater();
    act(() => result.current.loadMore());
    act(() => focus.leave());
    await answerLeft(page(2, ["left"], false));

    const answerRefresh = answerLater();
    act(() => focus.back());
    await answerRefresh(page(1, ["a"], true));
    expect(slugsOf(result)).toEqual(["a"]);
    expect(result.current.loadingMore).toBe(false);

    const answerMore = answerLater();
    act(() => result.current.loadMore());
    await answerMore(page(2, ["b"], false));
    expect(slugsOf(result)).toEqual(["a", "b"]);
  });

  it("drops a page asked for before the screen was left, and keeps the newer request's state", async () => {
    const result = await renderArticles();
    const answerLeft = answerLater();
    act(() => result.current.loadMore());
    act(() => focus.leave());
    const answerRefresh = answerLater();
    act(() => focus.back());
    await answerRefresh(page(1, ["a"], true));

    const answerMore = answerLater();
    act(() => result.current.loadMore());
    await answerLeft(page(2, ["left"], false));
    expect(slugsOf(result)).toEqual(["a"]);
    expect(result.current.loadingMore).toBe(true);

    await answerMore(page(2, ["b"], false));
    expect(slugsOf(result)).toEqual(["a", "b"]);
    expect(result.current.loadingMore).toBe(false);
  });

  it("drops a page asked for under the list a refresh has replaced since", async () => {
    const result = await renderArticles();
    act(() => focus.leave());
    const answerRefresh = answerLater();
    act(() => focus.back());
    const answerMore = answerLater();
    act(() => result.current.loadMore());

    // "a" was reported on its page, so the refresh no longer has it.
    await answerRefresh(page(1, ["b"], true));
    await answerMore(page(2, ["c"], false));
    expect(slugsOf(result)).toEqual(["b"]);
    expect(result.current.loadingMore).toBe(false);
  });
});
