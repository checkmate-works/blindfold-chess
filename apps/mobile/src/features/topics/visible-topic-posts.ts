import type { TopicPost } from "./topics-api";

/** The posts left once the screen's own blocks and reports are taken off. */
export function visibleTopicPosts(
  posts: readonly TopicPost[],
  hidden: {
    readonly blockedUserIds: ReadonlySet<string>;
    readonly reportedIds: ReadonlySet<string>;
  },
): TopicPost[] {
  return posts.filter(
    (post) =>
      !hidden.reportedIds.has(post.id) &&
      !(post.author && hidden.blockedUserIds.has(post.author.userId)),
  );
}
