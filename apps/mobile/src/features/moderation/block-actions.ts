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
   * wrote rather than the member: a comment under an announcement
   * (`topic_post`, by the comment's id), a game they published (`game`, by
   * the game's id) or a comment on a published game (`game_comment`, by the
   * comment's id). Absent, the report names the member (`user`). A block is
   * always on the member, whatever the report names.
   */
  readonly reportTarget?: Extract<
    ReportTarget,
    { targetType: "topic_post" | "game" | "game_comment" }
  >;
};

/** What the screen updates once a block or an unblock has landed. */
export type BlockCallbacks = {
  readonly onBlocked: (userId: string) => void;
  readonly onUnblocked: (userId: string) => void;
};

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

/** An Undo's own call: says nothing when it lands, only when it fails. */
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
