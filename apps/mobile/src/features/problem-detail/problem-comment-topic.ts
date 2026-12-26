import type { OwnProblemKind } from "../own-problems/own-problems-api";
import type { CommentTopic } from "../topic-comments/topic-comments-api";

/**
 * The comments of the problem `id` (`TopicComments`), in the language the app
 * is in, which is the locale a new comment's notification links are written
 * with. A puzzle's may give its solution away; a position-memory problem has
 * none.
 */
export function problemCommentTopic(
  kind: OwnProblemKind,
  id: string,
  locale: string,
): CommentTopic {
  const problem = kind === "puzzle" ? "puzzles" : "position-memory";
  return {
    path: `/${problem}/${encodeURIComponent(id)}/comments`,
    query: `locale=${encodeURIComponent(locale)}`,
    ...(kind === "puzzle" ? { hasSpoilers: true } : {}),
  };
}
