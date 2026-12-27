import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useNumberedPages } from "./use-numbered-pages";

type Page = { items: { slug: string }[]; page: number; totalPages: number };
type Answer = Page | "failed";

const fetchPage = vi.fn<(page: number, language: string) => Promise<Answer>>();

const page = (number: number, ...slugs: string[]): Page => ({
  items: slugs.map((slug) => ({ slug })),
  page: number,
  totalPages: 3,
});

/** The next request's answer, given when the test chooses to. */
function answerLater(): (answer: Answer) => Promise<void> {
  let resolve: (answer: Answer) => void = () => undefined;
  fetchPage.mockReturnValueOnce(new Promise<Answer>((r) => (resolve = r)));
  return (answer) => act(async () => resolve(answer));
}

function render(props: { language?: string; enabled?: boolean } = {}) {
  return renderHook(
    ({ language = "en", enabled = true }) =>
      useNumberedPages(fetchPage, language, enabled),
    { initialProps: props },
  );
}
type Rendered = ReturnType<typeof render>["result"];

const slugsOf = ({ current: { list } }: Rendered) =>
  list === null || list === "failed"
    ? list
    : list.items.map(({ slug }) => slug);

beforeEach(() => {
  fetchPage.mockReset();
});

describe("useNumberedPages", () => {
  it("reads nothing until it is enabled, and keeps the list when it no longer is", async () => {
    const { result, rerender } = render({ enabled: false });
    expect(fetchPage).not.toHaveBeenCalled();

    const answer = answerLater();
    rerender({ enabled: true });
    await answer(page(1, "a"));
    rerender({ enabled: false });
    rerender({ enabled: true });

    expect(slugsOf(result)).toEqual(["a"]);
    expect(fetchPage).toHaveBeenCalledTimes(1);
  });

  it("adds the next page without repeating an item", async () => {
    const first = answerLater();
    const { result } = render();
    await first(page(1, "a", "b"));

    const second = answerLater();
    act(() => void result.current.loadMore());
    expect(result.current.loadingMore).toBe(true);
    await second(page(2, "b", "c"));

    expect(fetchPage).toHaveBeenLastCalledWith(2, "en");
    expect(slugsOf(result)).toEqual(["a", "b", "c"]);
    expect(result.current.loadingMore).toBe(false);
  });

  it("keeps the list when the next page cannot be read", async () => {
    const first = answerLater();
    const { result } = render();
    await first(page(1, "a"));

    const second = answerLater();
    act(() => void result.current.loadMore());
    await second("failed");

    expect(slugsOf(result)).toEqual(["a"]);
    expect(result.current.loadingMore).toBe(false);
  });

  it("drops an answer in a language no longer asked for", async () => {
    const english = answerLater();
    const { result, rerender } = render({ language: "en" });
    const japanese = answerLater();
    rerender({ language: "ja" });

    await japanese(page(1, "ja"));
    await english(page(1, "en"));

    expect(slugsOf(result)).toEqual(["ja"]);
  });

  it("drops the next page of a list that was read again meanwhile", async () => {
    const first = answerLater();
    const { result } = render();
    await first(page(1, "a"));

    const second = answerLater();
    act(() => void result.current.loadMore());
    const again = answerLater();
    act(() => void result.current.reload());
    await again(page(1, "new"));
    await second(page(2, "b"));

    expect(slugsOf(result)).toEqual(["new"]);
  });
});
