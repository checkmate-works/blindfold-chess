import { useEffect } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const focus = vi.hoisted(() => ({ again: () => undefined as void }));
vi.mock("expo-router", () => ({
  // Focused from the mount; `focus.again()` is the screen coming back.
  useFocusEffect: (effect: () => void | (() => void)) => {
    useEffect(() => {
      focus.again = () => void effect();
      return effect();
    }, [effect]);
  },
}));
const language = vi.hoisted(() => ({ current: "en" }));
vi.mock("react-i18next", () => ({
  useTranslation: () => ({ i18n: { language: language.current } }),
}));
const auth = vi.hoisted(() => ({ current: {} as unknown }));
vi.mock("../../auth/use-auth", () => ({ useAuth: () => auth.current }));
// The real signal of the published games, whose module reads its lists
// through this one.
vi.mock("../shared-games/shared-games-api", () => ({}));
// The real Undo of a block, over an API that always lands.
vi.mock("../moderation/moderation-api", () => ({
  blockPlayer: () => Promise.resolve({ blocked: true }),
  unblockPlayer: () => Promise.resolve({ blocked: false }),
}));
vi.mock("./feed-api", () => ({ fetchFeedPage: vi.fn() }));

import { blockWithUndo } from "../moderation/block-actions";
import { takeModerationNotice } from "../moderation/moderation-notice";
import { notifySharedGamesChanged } from "../shared-games/use-shared-games";
import { fetchFeedPage, type FeedItem, type FeedPage } from "./feed-api";
import { resetFeedForTests, useFeed } from "./use-feed";

const fetchPage = vi.mocked(fetchFeedPage);

const signedInAs = (userId: string) => ({
  status: "signedIn",
  account: { userId, username: userId },
});

function joined(id: string): FeedItem {
  return {
    id,
    kind: "memberJoined",
    createdAt: "2026-12-20T00:00:00.000Z",
    actor: { userId: "u2", username: "alice", displayName: null },
    self: false,
    liked: false,
    likeCount: 0,
  };
}

function page(number: number, ids: string[], hasMore = false): FeedPage {
  return { items: ids.map(joined), page: number, hasMore };
}

const blocks = { blockedUserIds: new Set<string>(), onUnblocked: vi.fn() };

function renderFeed(enabled = true) {
  return renderHook(({ on }) => useFeed(on, blocks), {
    initialProps: { on: enabled },
  });
}
type Rendered = ReturnType<typeof renderFeed>["result"];

const idsOf = (result: Rendered) => {
  const { state } = result.current;
  return state.status === "loaded"
    ? state.items.map((i) => i.id)
    : state.status;
};

/**
 * Blocks a member on a page that is then left, and presses the Undo of the
 * notice it leaves: the page's callbacks reach nothing any more.
 */
async function undoBlockOfClosedPage(): Promise<void> {
  const gone = { onBlocked: () => undefined, onUnblocked: () => undefined };
  await blockWithUndo({ userId: "u2", name: "Alice" }, gone);
  const notice = takeModerationNotice();
  if (notice?.kind !== "blocked") throw new Error("no block notice");
  notice.undo();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

/** An answer the test gives when it chooses to. */
function deferred() {
  let resolve: (value: FeedPage | "failed") => void = () => undefined;
  const promise = new Promise<FeedPage | "failed">((r) => (resolve = r));
  return { promise, resolve };
}

beforeEach(() => {
  fetchPage.mockReset();
  resetFeedForTests();
  auth.current = signedInAs("viewer");
  language.current = "en";
  blocks.blockedUserIds = new Set();
  blocks.onUnblocked.mockReset();
});

describe("useFeed", () => {
  it("asks for nothing while it is not enabled", async () => {
    const { result } = renderFeed(false);
    act(() => notifySharedGamesChanged());
    await act(undoBlockOfClosedPage);
    expect(result.current.state).toEqual({ status: "loading" });
    expect(fetchPage).not.toHaveBeenCalled();
  });

  it("reads as many pages as are shown when the screen comes back", async () => {
    fetchPage
      .mockResolvedValueOnce(page(1, ["a"], true))
      .mockResolvedValueOnce(page(2, ["a", "b"], true));
    const { result } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));
    act(() => result.current.loadMore());
    await waitFor(() => expect(idsOf(result)).toEqual(["a", "b"]));

    fetchPage.mockClear();
    fetchPage
      .mockResolvedValueOnce(page(1, ["n"], true))
      .mockResolvedValueOnce(page(2, ["a"], true));
    act(() => focus.again());
    await waitFor(() => expect(idsOf(result)).toEqual(["n", "a"]));
    expect(fetchPage.mock.calls).toEqual([
      [1, "en"],
      [2, "en"],
    ]);
  });

  it("keeps the items shown when a refresh fails", async () => {
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const { result } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));

    fetchPage.mockResolvedValueOnce("failed");
    await act(() => result.current.reload());
    expect(idsOf(result)).toEqual(["a"]);
  });

  it("takes the items off once the server refuses the viewer", async () => {
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const { result } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));

    fetchPage.mockResolvedValueOnce("signUp");
    await act(() => result.current.reload());
    expect(result.current.state).toEqual({ status: "signUp" });
  });

  it("offers a failed next page again and keeps what is above it", async () => {
    fetchPage
      .mockResolvedValueOnce(page(1, ["a"], true))
      .mockResolvedValueOnce("failed")
      .mockResolvedValueOnce(page(2, ["b"]));
    const { result } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));
    act(() => result.current.loadMore());
    await waitFor(() =>
      expect(result.current.state).toMatchObject({ more: "failed" }),
    );
    act(() => result.current.loadMore());
    await waitFor(() => expect(idsOf(result)).toEqual(["a", "b"]));
    expect(result.current.state).toMatchObject({ hasMore: false });
  });

  it("does not show one member's items to the next one", async () => {
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const { result, rerender } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));

    const next = deferred();
    fetchPage.mockReturnValueOnce(next.promise);
    auth.current = signedInAs("other");
    rerender({ on: true });
    expect(result.current.state).toEqual({ status: "loading" });
    await act(async () => next.resolve(page(1, ["b"])));
    expect(idsOf(result)).toEqual(["b"]);
  });

  it("remembers nothing for an account whose id is not known", async () => {
    auth.current = { status: "signedIn", account: undefined };
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const first = renderFeed();
    await waitFor(() => expect(idsOf(first.result)).toEqual(["a"]));
    first.unmount();

    fetchPage.mockReturnValueOnce(deferred().promise);
    const second = renderFeed();
    expect(second.result.current.state).toEqual({ status: "loading" });
  });

  it("draws the last answer of this run at once", async () => {
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const first = renderFeed();
    await waitFor(() => expect(idsOf(first.result)).toEqual(["a"]));
    first.unmount();

    fetchPage.mockReturnValueOnce(deferred().promise);
    expect(idsOf(renderFeed().result)).toEqual(["a"]);
  });

  it("reads again when something changed among the published games", async () => {
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const { result } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));

    // The Undo of a block made on a game's page: the member is back.
    fetchPage.mockResolvedValueOnce(page(1, ["b", "a"]));
    act(() => notifySharedGamesChanged());
    await waitFor(() => expect(idsOf(result)).toEqual(["b", "a"]));
  });

  it("reads again when a block made on a page since left is undone", async () => {
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const { result } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));

    fetchPage.mockResolvedValueOnce(page(1, ["b", "a"]));
    await act(undoBlockOfClosedPage);
    expect(idsOf(result)).toEqual(["b", "a"]);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("stops hearing of an Undo when it is no longer enabled, and once unmounted", async () => {
    fetchPage.mockResolvedValue(page(1, ["a"]));
    const { result, rerender, unmount } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));

    rerender({ on: false });
    fetchPage.mockClear();
    await act(undoBlockOfClosedPage);
    expect(fetchPage).not.toHaveBeenCalled();

    rerender({ on: true });
    await waitFor(() => expect(fetchPage).toHaveBeenCalledOnce());
    unmount();
    await undoBlockOfClosedPage();
    expect(fetchPage).toHaveBeenCalledOnce();
  });

  it("draws only the later reading when one Undo sends both signals", async () => {
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const { result } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));

    const earlier = deferred();
    const later = deferred();
    fetchPage
      .mockReturnValueOnce(earlier.promise)
      .mockReturnValueOnce(later.promise);
    act(() => notifySharedGamesChanged());
    await act(undoBlockOfClosedPage);
    expect(fetchPage).toHaveBeenCalledTimes(3);

    await act(async () => later.resolve(page(1, ["new"])));
    expect(idsOf(result)).toEqual(["new"]);
    await act(async () => earlier.resolve(page(1, ["old"])));
    expect(idsOf(result)).toEqual(["new"]);
  });

  it("changes the like of an arrival and of a topic post, by the item's id", async () => {
    const post = {
      ...joined("f1"),
      kind: "topicPost",
      post: { id: "p1", liked: false, likeCount: 0 },
    } as unknown as FeedItem;
    fetchPage.mockResolvedValueOnce({
      items: [post, joined("f2")],
      page: 1,
      hasMore: false,
    });
    const { result } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["f1", "f2"]));

    act(() => result.current.setLike("f1", true, 1));
    act(() => result.current.setLike("f2", true, 5));
    expect(result.current.state).toMatchObject({
      items: [
        { id: "f1", post: { id: "p1", liked: true, likeCount: 1 } },
        { id: "f2", liked: true, likeCount: 5 },
      ],
    });
  });

  it("keeps a like made while a refresh was on its way", async () => {
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const { result } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));

    const refresh = deferred();
    fetchPage.mockReturnValueOnce(refresh.promise);
    act(() => focus.again());
    act(() => result.current.setLike("a", true, 1));
    await act(async () => refresh.resolve(page(1, ["a"])));
    expect(result.current.state).toMatchObject({
      items: [{ id: "a", liked: true, likeCount: 1 }],
    });
  });

  it("lets a blocked member go once a refresh begun after the block has answered", async () => {
    fetchPage.mockResolvedValueOnce(page(1, ["a"]));
    const { result, rerender } = renderFeed();
    await waitFor(() => expect(idsOf(result)).toEqual(["a"]));
    expect(blocks.onUnblocked).not.toHaveBeenCalled();

    blocks.blockedUserIds = new Set(["u2"]);
    rerender({ on: true });
    fetchPage.mockResolvedValueOnce("failed");
    await act(() => result.current.reload());
    expect(blocks.onUnblocked).not.toHaveBeenCalled();

    fetchPage.mockResolvedValueOnce(page(1, []));
    await act(() => result.current.reload());
    expect(blocks.onUnblocked).toHaveBeenCalledExactlyOnceWith("u2");
  });
});
