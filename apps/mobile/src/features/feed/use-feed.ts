import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { appendUnlisted } from "../../lib/append-unlisted";
import { subscribeBlockUndone } from "../moderation/block-actions";
import { subscribeSharedGamesChanged } from "../shared-games/use-shared-games";
import type { TopicPostsController } from "../topics/TopicPostsList";
import { fetchFeedPage, type FeedItem } from "./feed-api";

/**
 * - `loading`: nothing to show yet: draw rows of skeleton.
 * - `signUp`: the server does not show this viewer the timeline.
 * - `failed`: the first page failed and nothing was shown before.
 * - `loaded`: the items read so far, page by page; `more` is the "Load
 *   more" request's state.
 */
export type FeedState =
  | { readonly status: "loading" }
  | { readonly status: "signUp" }
  | { readonly status: "failed" }
  | {
      readonly status: "loaded";
      readonly items: readonly FeedItem[];
      /** The last page read; the next "Load more" asks for the one after. */
      readonly page: number;
      readonly hasMore: boolean;
      readonly more: "idle" | "loading" | "failed";
    };

type Loaded = Extract<FeedState, { status: "loaded" }>;

export type UseFeed = {
  readonly state: FeedState;
  /** Reads the next page under the list; nothing while one is under way. */
  readonly loadMore: () => void;
  /** Reads the timeline again, as many pages as it shows. */
  readonly reload: () => Promise<void>;
  /**
   * Puts the new like of the item `itemId` in the rows at once: a rank
   * update's or an arrival's own, or that of the post, game or chunk it holds.
   */
  readonly setLike: (itemId: string, liked: boolean, likeCount: number) => void;
};

/**
 * The timeline's last answer in this run, by viewer and language. See
 * {@link useFeed} for why it goes no further than memory.
 */
const lastAnswers = new Map<string, Loaded>();

/** Forgets the last answers. Tests only. */
export function resetFeedForTests(): void {
  lastAnswers.clear();
}

function appendItems(
  items: readonly FeedItem[],
  next: readonly FeedItem[],
): FeedItem[] {
  return appendUnlisted(items, next, (item) => item.id);
}

/**
 * Reads page 1 and on, one after another, until `pagesShown()` are read; it
 * is asked again after each page, so one added by "Load more" meanwhile is
 * read as well rather than cut off. The first page's failure is the answer;
 * a later page's ends the list where it got to, which keeps "Load more".
 */
async function fetchPages(
  pagesShown: () => number,
  locale: string,
): Promise<Loaded | "signUp" | "failed"> {
  const first = await fetchFeedPage(1, locale);
  if (typeof first === "string") return first;
  let loaded: Loaded = {
    status: "loaded",
    items: first.items,
    page: 1,
    hasMore: first.hasMore,
    more: "idle",
  };
  while (loaded.page < pagesShown() && loaded.hasMore) {
    const page = loaded.page + 1;
    const next = await fetchFeedPage(page, locale);
    if (typeof next === "string") break;
    loaded = {
      ...loaded,
      items: appendItems(loaded.items, next.items),
      page,
      hasMore: next.hasMore,
    };
  }
  return loaded;
}

function withLike(item: FeedItem, liked: boolean, likeCount: number): FeedItem {
  switch (item.kind) {
    case "topicPost":
      return { ...item, post: { ...item.post, liked, likeCount } };
    case "sharedGame":
      return { ...item, game: { ...item.game, liked, likeCount } };
    case "chunk":
      return { ...item, chunk: { ...item.chunk, liked, likeCount } };
    case "rankUpdate":
    case "memberJoined":
      return { ...item, liked, likeCount };
    default:
      return item;
  }
}

/**
 * The home timeline for the signed-in member, a page at a time.
 *
 * @description
 * It is never kept on the device. The items are other members' content, and
 * what of it the viewer may see changes with their blocks and reports and
 * with the text check: a stored copy could bring back, at the next launch,
 * something that is gone. The last answer lives in this run's memory only,
 * by viewer and language, so that home is drawn at once and refreshed behind
 * it; an account whose id is not known yet is not remembered, since the next
 * one signed in could then be shown its items.
 *
 * For the same reason it is read again each time home comes into focus, as
 * many pages as are shown, so coming back from an item deep in the list does
 * not cut it back to the first page. A refresh that fails keeps what is
 * shown.
 *
 * It also listens for the Undo of a block (`subscribeBlockUndone`). A member
 * may be blocked on any page home opens (a post's, a chunk's, a game's), and
 * the notice with the Undo then comes up on home once that page is left: by
 * then home has the focus and has been read without the member, and the page
 * is gone, so this signal is all that brings their items back. A change among
 * the published games (`subscribeSharedGamesChanged`) is listened for as well,
 * as the timeline shows those games. A game's page sends both for one Undo;
 * the timeline is then read twice, and only the later reading is drawn.
 *
 * `blocks` is the screen's own list of members just blocked, whose items the
 * rows leave out until the server does. Once a refresh begun after a block
 * has answered, the member is taken off that list: home stays mounted for
 * the whole run, so a member later unblocked from My Page would otherwise
 * stay missing until the app restarts.
 *
 * `enabled` false (no member, or not known yet) asks for nothing.
 */
export function useFeed(
  enabled: boolean,
  blocks: Pick<TopicPostsController, "blockedUserIds" | "onUnblocked">,
): UseFeed {
  const { i18n } = useTranslation();
  const auth = useAuth();
  const locale = i18n.language;
  const userId = auth.status === "signedIn" ? auth.account?.userId : undefined;
  const key = `${userId ?? `?${auth.status}`}|${locale}`;

  const initial = (): FeedState =>
    lastAnswers.get(key) ?? { status: "loading" };
  const [held, setHeld] = useState<{ key: string; state: FeedState }>(() => ({
    key,
    state: initial(),
  }));
  const state = held.key === key ? held.state : initial();
  if (held.key !== key) setHeld({ key, state });

  const latest = useRef({ key, locale, state, blocks });
  latest.current = { key, locale, state, blocks };
  // Counts the refreshes: only the newest one's answer is drawn, and a "Load
  // more" sent before it began is dropped, as it may hold what a block has
  // taken away since.
  const reading = useRef(0);
  // The likes changed since the newest refresh began, whose answer may have
  // been read before them.
  const likesSince = useRef(
    new Map<string, { liked: boolean; likeCount: number }>(),
  );

  const update = useCallback(
    (forKey: string, next: (prev: FeedState) => FeedState) => {
      setHeld((prev) => {
        if (prev.key !== forKey) return prev;
        const value = next(prev.state);
        if (value.status === "loaded") {
          if (!forKey.startsWith("?")) lastAnswers.set(forKey, value);
        } else {
          lastAnswers.delete(forKey);
        }
        return { key: forKey, state: value };
      });
    },
    [],
  );

  const reload = useCallback(async () => {
    const { key: forKey, locale: forLocale } = latest.current;
    const mine = ++reading.current;
    const blocked = [...latest.current.blocks.blockedUserIds];
    likesSince.current = new Map();
    const result = await fetchPages(() => {
      const now = latest.current;
      return now.key === forKey && now.state.status === "loaded"
        ? now.state.page
        : 1;
    }, forLocale);
    if (mine !== reading.current) return;
    if (typeof result === "string") {
      update(forKey, (prev) =>
        // A failed refresh keeps the items already shown.
        result === "failed" && prev.status === "loaded"
          ? prev
          : { status: result },
      );
      return;
    }
    const likes = likesSince.current;
    const items = result.items.map((item) => {
      const like = likes.get(item.id);
      return like ? withLike(item, like.liked, like.likeCount) : item;
    });
    update(forKey, () => ({ ...result, items }));
    for (const id of blocked) latest.current.blocks.onUnblocked(id);
  }, [update]);

  useFocusEffect(
    useCallback(() => {
      if (enabled) void reload();
      // `key` reads the timeline again for another viewer or language.
      // oxlint-disable-next-line react/exhaustive-deps
    }, [enabled, reload, key]),
  );

  useEffect(() => {
    if (!enabled) return;
    const readAgain = () => void reload();
    const stopGames = subscribeSharedGamesChanged(readAgain);
    const stopBlocks = subscribeBlockUndone(readAgain);
    return () => {
      stopGames();
      stopBlocks();
    };
  }, [enabled, reload]);

  const loadMore = useCallback(() => {
    const { key: forKey, locale: forLocale, state: shown } = latest.current;
    if (shown.status !== "loaded" || !shown.hasMore || shown.more === "loading")
      return;
    const page = shown.page + 1;
    const mine = reading.current;
    update(forKey, (prev) =>
      prev.status === "loaded" ? { ...prev, more: "loading" } : prev,
    );
    void fetchFeedPage(page, forLocale).then((next) => {
      update(forKey, (prev) => {
        if (prev.status !== "loaded") return prev;
        if (next === "signUp") return { status: "signUp" };
        // The list was read again meanwhile: this page is not its next one.
        if (mine !== reading.current || prev.page !== page - 1) {
          return { ...prev, more: "idle" };
        }
        if (next === "failed") return { ...prev, more: "failed" };
        return {
          ...prev,
          items: appendItems(prev.items, next.items),
          page,
          hasMore: next.hasMore,
          more: "idle",
        };
      });
    });
  }, [update]);

  const setLike = useCallback(
    (itemId: string, liked: boolean, likeCount: number) => {
      // `key` is the viewer who pressed: an answer that comes after another
      // member signed in changes nothing of theirs.
      if (latest.current.key !== key) return;
      likesSince.current.set(itemId, { liked, likeCount });
      update(key, (prev) =>
        prev.status === "loaded"
          ? {
              ...prev,
              items: prev.items.map((item) =>
                item.id === itemId ? withLike(item, liked, likeCount) : item,
              ),
            }
          : prev,
      );
    },
    [key, update],
  );

  return useMemo(
    () => ({ state, loadMore, reload, setLike }),
    [state, loadMore, reload, setLike],
  );
}
