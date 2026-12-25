import { useCallback, useMemo, useRef, useState } from "react";
import { useFocusEffect } from "expo-router";
import { useTranslation } from "react-i18next";

import { appendUnlisted } from "../../lib/append-unlisted";
import {
  fetchTopicPosts,
  topicPostsSourceKey,
  type TopicPost,
  type TopicPostsSource,
} from "./topics-api";

export type TopicPostsState =
  | { readonly status: "loading" }
  | { readonly status: "signUp" }
  | { readonly status: "notFound" }
  | { readonly status: "failed" }
  | {
      readonly status: "loaded";
      readonly posts: readonly TopicPost[];
      readonly page: number;
      readonly hasMore: boolean;
      readonly canPost: boolean;
      /** The next page is on its way, or its last read failed. */
      readonly more: "idle" | "loading" | "failed";
    };

export type TopicPostsList = {
  readonly state: TopicPostsState;
  readonly loadMore: () => void;
  /** Reads the first page again; the rows drawn stay until it answers. */
  readonly reload: () => Promise<void>;
  /** Puts a post's new like in the rows at once. */
  readonly setLike: (postId: string, liked: boolean, likeCount: number) => void;
};

/**
 * A list of posts, a page at a time: one topic's, the newest of all, a
 * member's or the ones the viewer liked.
 *
 * Read when the screen gains the focus and again each time it comes back,
 * so a post written, deleted, liked, reported or blocked on the page a row
 * opened shows on the way back; nothing is kept on the device. The rows
 * already drawn stay while the first page is read again, and an answer for
 * another source, language or reading is dropped. While `enabled` is false
 * (a signed-out viewer, a tab not shown) nothing is asked for.
 */
export function useTopicPosts(
  source: TopicPostsSource,
  enabled: boolean,
): TopicPostsList {
  const { i18n } = useTranslation();
  const locale = i18n.language;
  const request = `${topicPostsSourceKey(source)}|${locale}`;
  const [answer, setAnswer] = useState<{
    request: string;
    state: TopicPostsState;
  } | null>(null);
  // Counts the readings of the first page: a page that answers after a
  // newer reading began is not this list's any more.
  const reading = useRef(0);
  const sourceRef = useRef(source);
  sourceRef.current = source;

  const reload = useCallback(async () => {
    const mine = ++reading.current;
    const result = await fetchTopicPosts(sourceRef.current, 1, locale);
    if (mine !== reading.current) return;
    setAnswer({
      request,
      state:
        typeof result === "string"
          ? { status: result }
          : { status: "loaded", ...result, more: "idle" },
    });
    // `request` names the source and the language.
  }, [request, locale]);

  useFocusEffect(
    useCallback(() => {
      if (enabled) void reload();
    }, [enabled, reload]),
  );

  const state: TopicPostsState =
    answer?.request === request ? answer.state : { status: "loading" };

  const loadMore = useCallback(() => {
    if (state.status !== "loaded" || !state.hasMore || state.more === "loading")
      return;
    const mine = reading.current;
    const patch = (next: Partial<typeof state>) =>
      setAnswer((prev) =>
        prev?.request === request && prev.state.status === "loaded"
          ? { request, state: { ...prev.state, ...next } }
          : prev,
      );
    patch({ more: "loading" });
    void fetchTopicPosts(sourceRef.current, state.page + 1, locale).then(
      (result) => {
        if (mine !== reading.current) return;
        if (typeof result === "string") {
          patch({ more: "failed" });
          return;
        }
        setAnswer((prev) =>
          prev?.request === request && prev.state.status === "loaded"
            ? {
                request,
                state: {
                  ...prev.state,
                  posts: appendUnlisted(
                    prev.state.posts,
                    result.posts,
                    (post) => post.id,
                  ),
                  page: result.page,
                  hasMore: result.hasMore,
                  more: "idle",
                },
              }
            : prev,
        );
      },
    );
  }, [state, request, locale]);

  const setLike = useCallback(
    (postId: string, liked: boolean, likeCount: number) =>
      setAnswer((prev) =>
        prev && prev.state.status === "loaded"
          ? {
              ...prev,
              state: {
                ...prev.state,
                posts: prev.state.posts.map((post) =>
                  post.id === postId ? { ...post, liked, likeCount } : post,
                ),
              },
            }
          : prev,
      ),
    [],
  );

  return useMemo(
    () => ({ state, loadMore, reload, setLike }),
    [state, loadMore, reload, setLike],
  );
}
