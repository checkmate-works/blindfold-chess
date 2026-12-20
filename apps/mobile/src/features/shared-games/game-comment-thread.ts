import type { HiddenComments } from "../announcements/comment-thread";
import type { GameComment } from "./game-comments-api";

/**
 * Game Comment Threads (対局コメントのスレッド): how the comments on a
 * published game are put in order for the screen.
 *
 * @description
 * A comment is about one move (`ply`, the 0-based index of the move) or the
 * game as a whole (`ply: null`); a reply carries its parent's ply. The
 * screen shows the comments of the position on the board, and below the
 * moves every comment grouped by its move, so the answer is cut into
 * threads per ply.
 *
 * **Replies are drawn two levels deep.** A thread is its top-level comment
 * and, under it, every reply in it oldest first, side by side, whatever it
 * answers. A reply to a reply stays in that one list and says whom it
 * answers ("Replying to …"); the data keeps its `parentId`. The web nests
 * replies without limit, but on a phone's width a third level leaves the
 * text too narrow to read, and the announcement comments are drawn the same
 * two levels. Whether the app follows the web's nesting later is open
 * (Tracking: GitHub issue #213).
 */

/** The comments of one position: a move's index, or `null` for the game. */
export type CommentPly = number | null;

/** A reply as it is drawn under its thread's top-level comment. */
export type ThreadReply = {
  readonly comment: GameComment;
  /**
   * The reply it answers, when that is not the top-level comment: its line
   * then says "Replying to …", as the flat list no longer shows it by
   * indentation. `null` for a reply to the top-level comment.
   */
  readonly replyTo: GameComment | null;
};

/** A top-level comment and every reply under it, oldest first. */
export type CommentThread = {
  readonly comment: GameComment;
  readonly replies: readonly ThreadReply[];
};

/** The ply a board position's comments are about: ply 0 is the game's. */
export function commentPlyOfBoardPly(boardPly: number): CommentPly {
  return boardPly <= 0 ? null : boardPly - 1;
}

/** The board position a comment's ply is shown at: the game's at the start. */
export function boardPlyOfCommentPly(ply: CommentPly): number {
  return ply === null ? 0 : ply + 1;
}

/**
 * The comments left to draw once what the viewer blocked or reported on
 * this screen is taken off, in the order given.
 *
 * The server already leaves out what was blocked or reported before the
 * list was read; this takes off at once what the viewer blocks or reports
 * while looking at it. A comment that goes takes every reply under it,
 * however deep, as a reply to the top-level comment of a thread that went
 * would read as an answer to the comment above it, and a reply to a reply
 * that went would say "Replying to" a member the viewer no longer sees.
 */
export function visibleGameComments(
  comments: readonly GameComment[],
  { blockedUserIds, reportedIds }: HiddenComments,
): GameComment[] {
  const isHidden = (comment: GameComment) =>
    reportedIds.has(comment.id) ||
    (comment.author !== null && blockedUserIds.has(comment.author.userId));
  return withoutSubtrees(
    comments,
    comments.filter(isHidden).map((c) => c.id),
  );
}

/**
 * The comments without `ids` and every reply under them, however deep: what
 * the screen keeps once the viewer deleted a comment of theirs, whose
 * replies the server no longer sends either.
 */
export function withoutSubtrees(
  comments: readonly GameComment[],
  ids: readonly string[],
): GameComment[] {
  const gone = new Set(ids);
  // Replies come after their parents, but a comment added on this screen
  // may not; repeat until nothing more goes.
  let changed = gone.size > 0;
  while (changed) {
    changed = false;
    for (const c of comments) {
      if (!gone.has(c.id) && c.parentId !== null && gone.has(c.parentId)) {
        gone.add(c.id);
        changed = true;
      }
    }
  }
  return comments.filter((c) => !gone.has(c.id));
}

/**
 * `comment` in the list: in place of the one with its id (an edit, a like),
 * or after the others (a new comment or reply). A new reply finds its
 * thread by `threadId`, so its place in the list does not matter.
 */
export function withComment(
  comments: readonly GameComment[],
  comment: GameComment,
): GameComment[] {
  const at = comments.findIndex((c) => c.id === comment.id);
  if (at < 0) return [...comments, comment];
  return comments.map((c, i) => (i === at ? comment : c));
}

/**
 * The comments cut into two-level threads per ply, in the order the server
 * sent them (threads oldest first, replies oldest first). A reply whose
 * top-level comment is not in the list is left out: there is no thread to
 * draw it under, and on its own it would read as a new comment.
 */
export function threadsByPly(
  comments: readonly GameComment[],
): ReadonlyMap<CommentPly, readonly CommentThread[]> {
  const byId = new Map(comments.map((c) => [c.id, c]));
  const replies = new Map<string, ThreadReply[]>();
  for (const c of comments) {
    if (c.threadId === null) continue;
    const list = replies.get(c.threadId) ?? [];
    const parent = c.parentId === null ? undefined : byId.get(c.parentId);
    list.push({
      comment: c,
      replyTo: parent !== undefined && parent.id !== c.threadId ? parent : null,
    });
    replies.set(c.threadId, list);
  }

  const threads = new Map<CommentPly, CommentThread[]>();
  for (const c of comments) {
    if (c.threadId !== null) continue;
    const list = threads.get(c.ply) ?? [];
    list.push({
      comment: c,
      replies: (replies.get(c.id) ?? []).sort((a, b) =>
        a.comment.createdAt.localeCompare(b.comment.createdAt),
      ),
    });
    threads.set(c.ply, list);
  }
  return threads;
}

/**
 * The plies that have comments, in the order of the game: the game's own
 * (`null`) first, then each move. The list of every comment is drawn in
 * this order, and the move list marks these moves.
 */
export function commentedPlies(
  threads: ReadonlyMap<CommentPly, readonly CommentThread[]>,
): CommentPly[] {
  return [...threads.keys()].sort((a, b) =>
    a === null ? -1 : b === null ? 1 : a - b,
  );
}

/** How many comments a ply's threads hold, replies included. */
export function commentCount(threads: readonly CommentThread[]): number {
  return threads.reduce((sum, t) => sum + 1 + t.replies.length, 0);
}
