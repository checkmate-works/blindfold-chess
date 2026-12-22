import 'server-only';

/** What the thread order reads of a comment row. */
type CommentRow = {
  id: string;
  /** The comment this one answers; `null` for a top-level comment. */
  parentId: string | null;
  createdAt: Date;
};

function byCreatedAtThenId(a: CommentRow, b: CommentRow): number {
  const diff = a.createdAt.getTime() - b.createdAt.getTime();
  if (diff !== 0) return diff;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/**
 * The comments of `rows` a viewer may be shown, in reading order: top-level
 * comments oldest first, each followed by every reply in its thread oldest
 * first. `threadId` is the thread's top-level comment, `null` for that
 * comment itself.
 *
 * `isShowable` decides a row on its own merits. A reply is kept only when
 * every comment above it, up to the top of its thread, is among `rows` and
 * kept too, so no reply is shown under a comment the viewer cannot see. The
 * thread's top is found by walking up the parents, all of which are among
 * `rows` for a kept reply.
 */
export function shownThreadsInOrder<T extends CommentRow>(
  rows: readonly T[],
  isShowable: (row: T) => boolean
): { row: T; threadId: string | null }[] {
  const byId = new Map(rows.map((row) => [row.id, row]));
  const decided = new Map<string, boolean>();
  const roots = new Map<string, string>();

  const isShown = (row: T, visiting: Set<string>): boolean => {
    const known = decided.get(row.id);
    if (known !== undefined) return known;
    const parentChainLoopsBack = visiting.has(row.id);
    if (parentChainLoopsBack) return false;
    visiting.add(row.id);
    let shown = isShowable(row);
    if (shown && row.parentId === null) {
      roots.set(row.id, row.id);
    } else if (shown && row.parentId !== null) {
      const parent = byId.get(row.parentId);
      shown = parent !== undefined && isShown(parent, visiting);
      const root = shown && parent ? roots.get(parent.id) : undefined;
      if (root !== undefined) roots.set(row.id, root);
    }
    decided.set(row.id, shown);
    return shown;
  };

  const shown = rows.filter((row) => isShown(row, new Set()));
  const topLevel = shown.filter((row) => row.parentId === null).sort(byCreatedAtThenId);
  const repliesByThread = new Map<string, T[]>();
  for (const row of shown) {
    if (row.parentId === null) continue;
    const threadId = roots.get(row.id);
    if (threadId === undefined) continue;
    const replies = repliesByThread.get(threadId);
    if (replies) replies.push(row);
    else repliesByThread.set(threadId, [row]);
  }

  return topLevel.flatMap((top) => [
    { row: top, threadId: null },
    ...(repliesByThread.get(top.id) ?? [])
      .sort(byCreatedAtThenId)
      .map((reply) => ({ row: reply, threadId: top.id })),
  ]);
}
