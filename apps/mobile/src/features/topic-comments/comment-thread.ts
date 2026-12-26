import type { TopicComment } from "./topic-comments-api";

/** What the viewer took off the list on this screen since it was read. */
export type HiddenComments = {
  /** Members blocked here; their comments go, with the replies under them. */
  readonly blockedUserIds: ReadonlySet<string>;
  /** Comments reported here; each goes, with the replies under it. */
  readonly reportedIds: ReadonlySet<string>;
};

/** Whether the viewer took `content` off the list themselves on this screen. */
export function isHiddenHere(
  content: {
    readonly id: string;
    readonly author: { readonly userId: string } | null;
  },
  { blockedUserIds, reportedIds }: HiddenComments,
): boolean {
  return (
    reportedIds.has(content.id) ||
    (content.author !== null && blockedUserIds.has(content.author.userId))
  );
}

/**
 * The comments to draw once the viewer's blocks and reports made on this
 * screen are applied, in the order the server sent them.
 *
 * The server already leaves out what was blocked or reported before the list
 * was read; this takes off at once what the viewer blocks or reports while
 * looking at it, without waiting for the next reading. A top-level comment
 * that goes takes its replies with it, as the server sends a reply only under
 * a parent it sends: a reply left alone would read as an answer to the
 * comment above it.
 */
export function visibleComments<
  C extends Pick<TopicComment, "id" | "threadId" | "author">,
>(comments: readonly C[], hidden: HiddenComments): C[] {
  const isHidden = (comment: C) => isHiddenHere(comment, hidden);
  const hiddenThreads = new Set(
    comments.filter((c) => c.threadId === null && isHidden(c)).map((c) => c.id),
  );
  return comments.filter(
    (c) =>
      !isHidden(c) && (c.threadId === null || !hiddenThreads.has(c.threadId)),
  );
}
