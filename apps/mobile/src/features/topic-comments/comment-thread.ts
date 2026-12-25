import type { AnnouncementComment } from "./announcement-comments-api";

/** What the viewer took off the list on this screen since it was read. */
export type HiddenComments = {
  /** Members blocked here; their comments go, with the replies under them. */
  readonly blockedUserIds: ReadonlySet<string>;
  /** Comments reported here; each goes, with the replies under it. */
  readonly reportedIds: ReadonlySet<string>;
};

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
export function visibleComments(
  comments: readonly AnnouncementComment[],
  { blockedUserIds, reportedIds }: HiddenComments,
): AnnouncementComment[] {
  const isHidden = (comment: AnnouncementComment) =>
    reportedIds.has(comment.id) ||
    (comment.author !== null && blockedUserIds.has(comment.author.userId));
  const hiddenThreads = new Set(
    comments.filter((c) => c.threadId === null && isHidden(c)).map((c) => c.id),
  );
  return comments.filter(
    (c) =>
      !isHidden(c) && (c.threadId === null || !hiddenThreads.has(c.threadId)),
  );
}
