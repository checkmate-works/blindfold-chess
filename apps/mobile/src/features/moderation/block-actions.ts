import { createListeners } from "../../lib/listeners";
import {
  blockPlayer,
  unblockPlayer,
  type ReportTarget,
} from "./moderation-api";
import { moderationErrorKey } from "./moderation-errors";
import { postModerationNotice } from "./moderation-notice";

/** The member a block or an unblock is about, as the screen shows them. */
export type ModeratedPlayer = {
  readonly userId: string;
  readonly name: string;
  /**
   * What a report from the sheet names, when it is something the member
   * wrote rather than the member, by its own id. Absent, the report names
   * the member. A block is always on the member, whatever the report names.
   */
  readonly reportTarget?: Extract<
    ReportTarget,
    {
      targetType:
        | "topic_post"
        | "game"
        | "game_comment"
        | "chunk"
        | "position"
        | "article"
        | "chunk_edit_request"
        | "position_edit_request";
    }
  >;
};

/** What the screen updates once a block or an unblock has landed. */
export type BlockCallbacks = {
  readonly onBlocked: (userId: string) => void;
  readonly onUnblocked: (userId: string) => void;
};

const blockUndone = createListeners();

/**
 * Calls `listener` each time the Undo of a block has landed, whichever screen
 * the block was made on. Returns the function that stops it.
 *
 * For a screen that lists members' content and stays mounted under the pages
 * it opens. A page may close, or be left, once its member is blocked, and the
 * notice with the Undo then comes up on the screen underneath. The Undo still
 * runs the {@link BlockCallbacks} of the page that made the block, but that
 * page is gone and they change nothing on screen. The screen underneath was
 * read again without the member when it came back, so this is the only word it
 * gets that their items may be shown again.
 *
 * Not called when the unblock failed: the block still stands then.
 */
export function subscribeBlockUndone(listener: () => void): () => void {
  return blockUndone.subscribe(listener);
}

/**
 * Blocks at once, with no question asked, and posts "Blocked <name>." with
 * Undo: an action Undo can take back runs straight away and its notice
 * carries the Undo, rather than a confirmation before it. Undo unblocks.
 * A failure of either call posts its words instead. Resolves to whether the
 * block landed.
 */
export async function blockWithUndo(
  player: ModeratedPlayer,
  callbacks: BlockCallbacks,
): Promise<boolean> {
  const result = await blockPlayer(player.userId);
  if ("error" in result) {
    postModerationNotice({
      kind: "failed",
      errorKey: moderationErrorKey(result.error),
    });
    return false;
  }
  callbacks.onBlocked(player.userId);
  postModerationNotice({
    kind: "blocked",
    name: player.name,
    undo: () => void unblockSilently(player, callbacks),
  });
  return true;
}

/**
 * Unblocks at once and posts "Unblocked <name>." with Undo, which blocks
 * again; the mirror of {@link blockWithUndo}, for the blocked members list.
 * Resolves to whether the unblock landed.
 */
export async function unblockWithUndo(
  player: ModeratedPlayer,
  callbacks: BlockCallbacks,
): Promise<boolean> {
  const result = await unblockPlayer(player.userId);
  if ("error" in result) {
    postModerationNotice({
      kind: "failed",
      errorKey: moderationErrorKey(result.error),
    });
    return false;
  }
  callbacks.onUnblocked(player.userId);
  postModerationNotice({
    kind: "unblocked",
    name: player.name,
    undo: () => void blockSilently(player, callbacks),
  });
  return true;
}

/**
 * An Undo's own call: says nothing to the player when it lands, only when it
 * fails. The screens listening through {@link subscribeBlockUndone} hear of
 * it after the callbacks have run.
 */
async function unblockSilently(
  player: ModeratedPlayer,
  callbacks: BlockCallbacks,
): Promise<void> {
  const result = await unblockPlayer(player.userId);
  if ("error" in result) {
    postModerationNotice({
      kind: "failed",
      errorKey: moderationErrorKey(result.error),
    });
    return;
  }
  callbacks.onUnblocked(player.userId);
  blockUndone.notify();
}

async function blockSilently(
  player: ModeratedPlayer,
  callbacks: BlockCallbacks,
): Promise<void> {
  const result = await blockPlayer(player.userId);
  if ("error" in result) {
    postModerationNotice({
      kind: "failed",
      errorKey: moderationErrorKey(result.error),
    });
    return;
  }
  callbacks.onBlocked(player.userId);
}
