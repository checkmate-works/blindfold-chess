import { useMemo, useState } from "react";

import type { HiddenComments } from "../topic-comments/comment-thread";

export type HiddenByMe = {
  /** What to leave out of the screen's rows (`isHiddenHere`). */
  readonly hidden: HiddenComments;
  /** The three callbacks of `PlayerActionsSheet`. */
  readonly onBlocked: (userId: string) => void;
  readonly onUnblocked: (userId: string) => void;
  readonly onReported: (contentId: string) => void;
};

/**
 * What the viewer blocked or reported on this screen, for as long as it is
 * open, so that the rows go at once rather than at the next reading; a
 * block's Undo brings its author's rows back. The server leaves both out of
 * every later reading, so nothing needs to outlive the screen.
 *
 * The answer keeps its identity until something is blocked or reported.
 */
export function useHiddenByMe(): HiddenByMe {
  const [blockedUserIds, setBlockedUserIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [reportedIds, setReportedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  return useMemo(
    () => ({
      hidden: { blockedUserIds, reportedIds },
      onBlocked: (userId) =>
        setBlockedUserIds((ids) => new Set(ids).add(userId)),
      onUnblocked: (userId) =>
        setBlockedUserIds((ids) => {
          const next = new Set(ids);
          next.delete(userId);
          return next;
        }),
      onReported: (contentId) =>
        setReportedIds((ids) => new Set(ids).add(contentId)),
    }),
    [blockedUserIds, reportedIds],
  );
}
