import {
  isHiddenHere,
  type HiddenComments,
} from "../topic-comments/comment-thread";
import type { TopicPost } from "./topics-api";

/** The posts left once the screen's own blocks and reports are taken off. */
export function visibleTopicPosts(
  posts: readonly TopicPost[],
  hidden: HiddenComments,
): TopicPost[] {
  return posts.filter((post) => !isHiddenHere(post, hidden));
}
