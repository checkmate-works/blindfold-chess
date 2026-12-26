import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

import { appendUnlisted } from "../../lib/append-unlisted";
import {
  fetchMemberArticlesPage,
  type MemberArticleSummary,
} from "./articles-api";

/**
 * The member articles one member published, as far as they have been read.
 *
 * - `notFound`: the viewer may not be shown the member (any more).
 * - `failed`: the first page could not be read.
 */
export type MemberArticlesState =
  | { status: "loading" }
  | { status: "notFound" }
  | { status: "failed" }
  | {
      status: "loaded";
      articles: MemberArticleSummary[];
      page: number;
      hasMore: boolean;
    };

/**
 * Reads `username`'s member articles, newest first, while `enabled` (the
 * viewer is a member with a username; nobody else is sent any).
 *
 * The first page is read again each time the screen comes back into focus:
 * an article the viewer reported on its page, or whose author they blocked
 * there, is then gone from the list they return to.
 */
export function useMemberArticles(
  username: string,
  enabled: boolean,
): {
  state: MemberArticlesState;
  loadingMore: boolean;
  loadMore: () => void;
} {
  const [state, setState] = useState<MemberArticlesState>({
    status: "loading",
  });
  const [loadingMore, setLoadingMore] = useState(false);
  // Only the newest read may write: an answer for an earlier focus or
  // another member is dropped, and so is a "Load more" sent under a list that
  // a refresh has replaced since.
  const generation = useRef(0);

  useFocusEffect(
    useCallback(() => {
      if (!enabled || username === "") return;
      const current = ++generation.current;
      void fetchMemberArticlesPage(username, 1).then((result) => {
        if (generation.current !== current) return;
        // This answer replaces the list, so a "Load more" still on its way is
        // dropped when it comes. It cannot clear `loadingMore` itself then,
        // as a newer one may be under way: it is cleared here, or the row
        // would stay disabled for as long as the screen is mounted.
        generation.current += 1;
        setLoadingMore(false);
        setState(
          typeof result === "string"
            ? { status: result }
            : { status: "loaded", ...result },
        );
      });
      return () => {
        generation.current += 1;
      };
    }, [username, enabled]),
  );

  const loadMore = () => {
    if (state.status !== "loaded" || !state.hasMore || loadingMore) return;
    const current = generation.current;
    setLoadingMore(true);
    void fetchMemberArticlesPage(username, state.page + 1).then((result) => {
      if (generation.current !== current) return;
      setLoadingMore(false);
      // A failed page leaves the list as it is; the row stays to try again.
      if (typeof result === "string") return;
      setState({
        status: "loaded",
        articles: appendUnlisted(
          state.articles,
          result.articles,
          (article) => article.slug,
        ),
        page: result.page,
        hasMore: result.hasMore,
      });
    });
  };

  return { state, loadingMore, loadMore };
}
