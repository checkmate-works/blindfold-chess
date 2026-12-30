import { useCallback, useEffect, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import { useAuth } from "../../auth/use-auth";
import { appendUnlisted } from "../../lib/append-unlisted";
import { createListeners } from "../../lib/listeners";
import {
  fetchLikedSharedGamesPage,
  fetchMemberSharedGames,
  fetchOwnSharedGamesPage,
  fetchSharedGamesPage,
  type SharedGameSummary,
  type SharedGamesFailure,
  type SharedGamesPage,
  type SharedGamesSort,
} from "./shared-games-api";

/** Which list: every member's or the viewer's own, in an order, those they liked, or one member's. */
export type SharedGamesSource =
  | { readonly kind: "all"; readonly sort: SharedGamesSort }
  | { readonly kind: "mine"; readonly sort: SharedGamesSort }
  | { readonly kind: "liked" }
  | { readonly kind: "member"; readonly username: string };

/**
 * - `loading` — nothing to show yet: draw rows of skeleton.
 * - `signUp` — signed out, or without a username: offer what is missing.
 * - `notFound` — one member's list only: the viewer may not be shown the
 *   member. Unlike a failure it replaces games already shown, since it is
 *   what the server answers once either side has blocked the other.
 * - `failed` — the first page failed and nothing was shown before.
 * - `loaded` — the games read so far, page by page; `more` is the
 *   "Load more" request's state.
 */
export type SharedGamesState =
  | { readonly status: "loading" }
  | { readonly status: "signUp" }
  | { readonly status: "notFound" }
  | { readonly status: "failed" }
  | {
      readonly status: "loaded";
      readonly games: readonly SharedGameSummary[];
      /** The last page read; the next "Load more" asks for the one after. */
      readonly page: number;
      readonly hasMore: boolean;
      readonly more: "idle" | "loading" | "failed";
    };

type Loaded = Extract<SharedGamesState, { status: "loaded" }>;

/**
 * Adds a page under the games already listed. A game already there is not
 * listed twice: a game published between two reads moves every later game
 * one place down, so the next page starts with the last game of this one.
 */
export function appendSharedGames(
  games: readonly SharedGameSummary[],
  next: readonly SharedGameSummary[],
): SharedGameSummary[] {
  return appendUnlisted(games, next, (g) => g.id);
}

const changes = createListeners();

/**
 * Says that what the lists show may have changed elsewhere: a block, its
 * Undo, or a report made on a game's page, a game withdrawn. Every mounted
 * list reads itself again, the one under the page included: the page's
 * block notice and its Undo come up on the list once the page has gone
 * back, and the Undo's callback is the page's, which is no longer there to
 * reload anything itself.
 */
export function notifySharedGamesChanged(): void {
  changes.notify();
}

/**
 * Calls `listener` on each {@link notifySharedGamesChanged}, for a list of
 * its own making that shows published games among other things (the home
 * timeline). Returns the function that stops it.
 */
export function subscribeSharedGamesChanged(listener: () => void): () => void {
  return changes.subscribe(listener);
}

/**
 * The last answer of each list in this run, by viewer, language and list,
 * so a list shown again (the other side of the play tab, coming back from a
 * game) is drawn at once from what it showed and refreshed behind it, as
 * `useCachedResource` does for public content. It is kept in memory only,
 * never on the device: the games are other members' content tied to the
 * viewer's blocks and reports, which a copy that outlives the run could show
 * after they have changed.
 */
const lastAnswers = new Map<string, Loaded>();

/** Forgets the lists' last answers. Tests only. */
export function resetSharedGamesForTests(): void {
  lastAnswers.clear();
  changes.clear();
}

async function fetchPage(
  source: SharedGamesSource,
  page: number,
  locale: string,
): Promise<SharedGamesPage | SharedGamesFailure> {
  switch (source.kind) {
    case "all":
      return fetchSharedGamesPage({ sort: source.sort, page, locale });
    case "mine":
      return fetchOwnSharedGamesPage({ sort: source.sort, page, locale });
    case "liked":
      return fetchLikedSharedGamesPage({ page, locale });
    case "member":
      return fetchMemberSharedGames(source.username, { page, locale });
  }
}

/** What names a list among a viewer's lists in one language. */
function sourceKeyOf(source: SharedGamesSource): string {
  switch (source.kind) {
    case "all":
      return `all:${source.sort}`;
    case "mine":
      return `mine:${source.sort}`;
    case "liked":
      return "liked";
    case "member":
      return `member:${source.username}`;
  }
}

/**
 * Reads page 1 and on again, one after another, into one list, until
 * `pagesShown()` are read; it is asked again after each page, so one added by
 * "Load more" meanwhile is read as well rather than cut off. The first page's
 * failure is the answer; a later page's ends the list where it got to, which
 * keeps "Load more" for the rest.
 */
async function fetchPages(
  source: SharedGamesSource,
  pagesShown: () => number,
  locale: string,
): Promise<Loaded | SharedGamesFailure> {
  const first = await fetchPage(source, 1, locale);
  if (typeof first === "string") return first;
  let loaded: Loaded = {
    status: "loaded",
    games: first.games,
    page: 1,
    hasMore: first.hasMore,
    more: "idle",
  };
  while (loaded.page < pagesShown() && loaded.hasMore) {
    const next = await fetchPage(source, loaded.page + 1, locale);
    if (typeof next === "string") break;
    loaded = {
      ...loaded,
      games: appendSharedGames(loaded.games, next.games),
      page: next.page,
      hasMore: next.hasMore,
    };
  }
  return loaded;
}

export type UseSharedGames = {
  state: SharedGamesState;
  /** Reads the next page under the list; nothing while one is under way. */
  loadMore: () => void;
  /** Reads the list again, as many pages as it shows. */
  reload: () => Promise<void>;
  /** Puts the new like of the game `id` in the list at once. */
  setLike: (id: string, liked: boolean, likeCount: number) => void;
};

/**
 * One list of published games for the signed-in member: read when its
 * screen comes into focus, when `source` or the viewer changes, and when
 * {@link notifySharedGamesChanged} says something changed; then a page more
 * at a time from "Load more". A refresh reads as many pages as are shown,
 * so returning from a game deep in the list does not cut it back to the
 * first page, and keeps what is shown when it fails. Refreshes overlap (a
 * block and its Undo in quick succession): the newest one begun is the one
 * drawn, whichever answers last.
 *
 * `enabled` false (signed out, the side not shown) asks for nothing.
 */
export function useSharedGames(
  source: SharedGamesSource,
  enabled: boolean,
): UseSharedGames {
  const { i18n } = useTranslation();
  const auth = useAuth();
  const locale = i18n.language;
  const viewer =
    auth.status === "signedIn" ? (auth.account?.userId ?? "") : auth.status;
  const key = `${viewer}|${locale}|${sourceKeyOf(source)}`;

  const initial = (): SharedGamesState =>
    lastAnswers.get(key) ?? { status: "loading" };
  const [held, setHeld] = useState<{ key: string; state: SharedGamesState }>(
    () => ({ key, state: initial() }),
  );
  const state = held.key === key ? held.state : initial();
  if (held.key !== key) setHeld({ key, state });

  const latest = useRef({ key, source, locale, state });
  latest.current = { key, source, locale, state };
  // Counts the refreshes: only the newest one's answer is drawn, and a "Load
  // more" sent before it began is dropped, as it may hold what a block or a
  // report has taken away since.
  const reading = useRef(0);
  // The likes changed since the newest refresh began, whose answer may have
  // been read before them.
  const likesSince = useRef(
    new Map<string, { liked: boolean; likeCount: number }>(),
  );

  const update = useCallback(
    (forKey: string, next: (prev: SharedGamesState) => SharedGamesState) => {
      setHeld((prev) => {
        if (prev.key !== forKey) return prev;
        const value = next(prev.state);
        if (value.status === "loaded") lastAnswers.set(forKey, value);
        if (value.status === "notFound") lastAnswers.delete(forKey);
        return { key: forKey, state: value };
      });
    },
    [],
  );

  const reload = useCallback(async () => {
    const {
      key: forKey,
      source: forSource,
      locale: forLocale,
    } = latest.current;
    const mine = ++reading.current;
    likesSince.current = new Map();
    const pagesShown = () => {
      const now = latest.current;
      return now.key === forKey && now.state.status === "loaded"
        ? now.state.page
        : 1;
    };
    const result = await fetchPages(forSource, pagesShown, forLocale);
    if (mine !== reading.current) return;
    const likes = likesSince.current;
    update(forKey, (prev) => {
      if (typeof result !== "string") {
        return {
          ...result,
          games: result.games.map((g) => ({ ...g, ...likes.get(g.id) })),
        };
      }
      if (result !== "failed") return { status: result };
      // A failed refresh keeps the games already shown.
      return prev.status === "loaded" ? prev : { status: "failed" };
    });
  }, [update]);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      void reload();
      // `key` reads the list again when what it names changes.
      // oxlint-disable-next-line react/exhaustive-deps
    }, [enabled, reload, key]),
  );

  useEffect(() => {
    if (!enabled) return;
    return changes.subscribe(() => void reload());
  }, [enabled, reload]);

  const loadMore = useCallback(() => {
    const {
      key: forKey,
      source: forSource,
      locale: forLocale,
    } = latest.current;
    const shown = latest.current.state;
    if (shown.status !== "loaded" || !shown.hasMore || shown.more === "loading")
      return;
    const page = shown.page + 1;
    const mine = reading.current;
    update(forKey, (prev) =>
      prev.status === "loaded" ? { ...prev, more: "loading" } : prev,
    );
    void fetchPage(forSource, page, forLocale).then((next) => {
      update(forKey, (prev) => {
        if (prev.status !== "loaded") return prev;
        // A refresh began after this page was asked for: its answer decides,
        // even over "notFound", which a block undone since may have caused.
        if (mine !== reading.current) return { ...prev, more: "idle" };
        if (next === "notFound") return { status: "notFound" };
        // The list was replaced by one this page does not follow.
        if (prev.page !== page - 1) return { ...prev, more: "idle" };
        if (typeof next === "string") return { ...prev, more: "failed" };
        return {
          ...prev,
          games: appendSharedGames(prev.games, next.games),
          page: next.page,
          hasMore: next.hasMore,
          more: "idle",
        };
      });
    });
  }, [update]);

  const setLike = useCallback(
    (id: string, liked: boolean, likeCount: number) => {
      // `key` is the list and the viewer the press was made in: an answer
      // that comes after either changed is not for the list now shown.
      if (latest.current.key !== key) return;
      likesSince.current.set(id, { liked, likeCount });
      update(key, (prev) =>
        prev.status === "loaded"
          ? {
              ...prev,
              games: prev.games.map((g) =>
                g.id === id ? { ...g, liked, likeCount } : g,
              ),
            }
          : prev,
      );
    },
    [key, update],
  );

  return { state, loadMore, reload, setLike };
}
