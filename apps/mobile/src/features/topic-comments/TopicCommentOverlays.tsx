import { useMemo, useState, type RefObject } from "react";

import {
  ModerationSnackbar,
  PlayerActionsSheet,
  type ModeratedPlayer,
} from "../moderation";
import type { HiddenComments } from "./comment-thread";
import {
  TopicCommentComposerSheet,
  type CommentComposeTarget,
} from "./TopicCommentComposerSheet";
import type { CommentTopic } from "./topic-comments-api";

/**
 * What a screen holds for a topic's comments: the props `TopicComments`
 * takes besides its topic (`list`), and what `TopicCommentOverlays` draws
 * from.
 */
export type TopicCommentsController = {
  /** Spread onto `TopicComments`. */
  readonly list: {
    readonly hidden: HiddenComments;
    readonly onActions: (player: ModeratedPlayer) => void;
    readonly onCompose: (target: CommentComposeTarget) => void;
    readonly refreshKey: number;
  };
  readonly actionsFor: ModeratedPlayer | null;
  readonly composing: CommentComposeTarget | null;
  readonly closeActions: () => void;
  readonly closeComposer: () => void;
  /** A comment was stored, changed or deleted: the list reads again. */
  readonly refresh: () => void;
  readonly onBlocked: (userId: string) => void;
  readonly onUnblocked: (userId: string) => void;
  readonly onReported: (commentId: string) => void;
};

/**
 * The state behind a screen's comments: which sheet is open and for what,
 * when the list is to be read again, and what the viewer blocked or
 * reported on this screen.
 *
 * The screen keeps the blocks and reports made here for as long as it is
 * open, so a comment goes from the list at once rather than at the next
 * reading; a block's Undo brings its author's comments back. The server
 * leaves both out of every later reading, so nothing needs to outlive the
 * screen.
 *
 * ```tsx
 * const comments = useTopicCommentsController();
 * const { scrollRef, onScrollViewLayout, scrollIntoView } = useScrollIntoView();
 * return (
 *   <Screen>
 *     <ScrollView ref={scrollRef} onLayout={onScrollViewLayout}>
 *       …
 *       <TopicComments
 *         topic={topic}
 *         {...comments.list}
 *         focusCommentId={params.comment}
 *         scrollIntoView={scrollIntoView}
 *       />
 *     </ScrollView>
 *     <TopicCommentOverlays topic={topic} controller={comments} />
 *   </Screen>
 * );
 * ```
 */
export function useTopicCommentsController(): TopicCommentsController {
  const [actionsFor, setActionsFor] = useState<ModeratedPlayer | null>(null);
  const [composing, setComposing] = useState<CommentComposeTarget | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [blockedUserIds, setBlockedUserIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const [reportedIds, setReportedIds] = useState<ReadonlySet<string>>(
    () => new Set(),
  );
  return useMemo(
    () => ({
      list: {
        hidden: { blockedUserIds, reportedIds },
        onActions: setActionsFor,
        onCompose: setComposing,
        refreshKey,
      },
      actionsFor,
      composing,
      closeActions: () => setActionsFor(null),
      closeComposer: () => setComposing(null),
      refresh: () => setRefreshKey((key) => key + 1),
      onBlocked: (userId) =>
        setBlockedUserIds((ids) => new Set(ids).add(userId)),
      onUnblocked: (userId) =>
        setBlockedUserIds((ids) => {
          const next = new Set(ids);
          next.delete(userId);
          return next;
        }),
      onReported: (commentId) =>
        setReportedIds((ids) => new Set(ids).add(commentId)),
    }),
    [actionsFor, composing, refreshKey, blockedUserIds, reportedIds],
  );
}

/**
 * The sheets a topic's comments open, and the snackbar a block answers
 * with: the composer (a new comment, a reply, the viewer's own comment's
 * Edit and Delete), and Report and Block on another member's comment.
 *
 * Drawn last in the screen's outermost view, outside its scrolling body:
 * that is where `ModerationSnackbar` has to be, and a sheet inside a
 * scroll view would scroll away with it. `topic` is `null` until the page
 * the comments are under has loaded; no comment can be written before.
 */
export function TopicCommentOverlays({
  topic,
  controller,
  leaving,
}: {
  topic: CommentTopic | null;
  controller: TopicCommentsController;
  /**
   * For a page that closes as a block made on it lands (a chunk's, when its
   * author is blocked): the ref it sets to true before it goes back, so the
   * block's notice is left to the screen underneath (`ModerationSnackbar`).
   */
  leaving?: RefObject<boolean>;
}) {
  return (
    <>
      {topic !== null && (
        <TopicCommentComposerSheet
          topic={topic}
          target={controller.composing}
          onClose={controller.closeComposer}
          onChanged={controller.refresh}
        />
      )}
      <PlayerActionsSheet
        player={controller.actionsFor}
        onClose={controller.closeActions}
        onBlocked={controller.onBlocked}
        onUnblocked={controller.onUnblocked}
        onReported={controller.onReported}
      />
      <ModerationSnackbar leaving={leaving} />
    </>
  );
}
