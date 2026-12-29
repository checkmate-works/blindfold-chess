import type {
  MobileBlockedPlayer,
  MobileBlockRequest,
  MobileReportRequest,
  ReportReason,
} from "@blindfold-chess/features/mobile-api";

import { isRecord } from "../../auth/json-guards";
import { readMobileJson, writeMobileRecord } from "../../auth/read-mobile-json";

/**
 * Reporting and blocking other members from the app (`/api/mobile/v1/reports`
 * and `/api/mobile/v1/blocks`).
 *
 * Every function resolves, never rejects: to what the server confirmed, or to
 * `{ error }` with the server's error code (`rateLimited`, `userNotFound`, …),
 * the call's own failure (`signedOut`, `offline`, `unavailable`), or
 * `serverError` when a 2xx answer is not the shape asked for. The screens
 * turn the code into words with `moderationErrorKey`.
 */
export type ModerationFailure = { readonly error: string };

export type BlockedPlayer = MobileBlockedPlayer;

/**
 * What a report names: a member by their `userId`, or one item of theirs by
 * its own id.
 *
 * A comment or a published game is reported as itself rather than as its
 * author so that the moderators receive its text (a comment's body, a game's
 * title and description) as the evidence, and act on that one item;
 * blocking stays about the author either way. The two kinds of comment are
 * two target types because the server keeps them in different tables: an
 * announcement's comments are forum posts, a game's are `game_comments`.
 */
export type ReportTarget =
  | { readonly targetType: "user"; readonly targetId: string }
  | { readonly targetType: "topic_post"; readonly targetId: string }
  | { readonly targetType: "game"; readonly targetId: string }
  | { readonly targetType: "game_comment"; readonly targetId: string }
  | { readonly targetType: "chunk"; readonly targetId: string }
  | { readonly targetType: "position"; readonly targetId: string }
  | { readonly targetType: "article"; readonly targetId: string }
  | { readonly targetType: "chunk_edit_request"; readonly targetId: string }
  | {
      readonly targetType: "position_edit_request";
      readonly targetId: string;
    };

/**
 * Sends a report on `target` to the moderators (`POST /reports`), with a
 * reason and, for `other` required, free text of at most 1000 characters.
 *
 * Success includes `alreadyReported`: the server records nothing new when the
 * same target was reported again or a report on it is still open. The app
 * thanks the reporter the same way either way, as the web does, so a second
 * tap does not read as a failure.
 */
export async function sendReport(
  target: ReportTarget,
  reason: ReportReason,
  details?: string,
): Promise<{ alreadyReported: boolean } | ModerationFailure> {
  const request: MobileReportRequest = {
    targetType: target.targetType,
    targetId: target.targetId,
    reason,
    ...(details ? { details } : {}),
  };
  const result = await writeMobileRecord("/reports", {
    method: "POST",
    body: request,
  });
  if ("error" in result) return result;
  const { success, alreadyReported } = result.body;
  return success === true && typeof alreadyReported === "boolean"
    ? { alreadyReported }
    : { error: "serverError" };
}

/** Reports another member (`targetType: "user"`); see {@link sendReport}. */
export async function reportPlayer(
  userId: string,
  reason: ReportReason,
  details?: string,
): Promise<{ alreadyReported: boolean } | ModerationFailure> {
  return sendReport({ targetType: "user", targetId: userId }, reason, details);
}

/**
 * Blocks a member: neither of the two then appears on the other's
 * leaderboards.
 *
 * Blocking and unblocking are two idempotent calls (`POST /blocks`,
 * `DELETE /blocks/<userId>`) rather than the web's toggle, because the app
 * holds them as separate actions — a block and its Undo, an unblock from the
 * blocked members list and its Undo — and a toggle sent twice (a retry after
 * a lost answer) would undo itself. Blocking someone already blocked
 * succeeds. The target is a `userId`, which the server hands out only on
 * rows whose name is shown, so only a member whose name was seen can be
 * blocked.
 */
export async function blockPlayer(
  userId: string,
): Promise<{ blocked: true } | ModerationFailure> {
  const request: MobileBlockRequest = { userId };
  const result = await writeMobileRecord("/blocks", {
    method: "POST",
    body: request,
  });
  if ("error" in result) return result;
  return result.body.blocked === true
    ? { blocked: true }
    : { error: "serverError" };
}

/**
 * Removes a block. Succeeds also when the member was not blocked, so an Undo
 * sent twice, or after the block failed to land, still ends unblocked (see
 * `blockPlayer` for why the two are separate calls).
 */
export async function unblockPlayer(
  userId: string,
): Promise<{ blocked: false } | ModerationFailure> {
  const result = await writeMobileRecord(
    `/blocks/${encodeURIComponent(userId)}`,
    {
      method: "DELETE",
    },
  );
  if ("error" in result) return result;
  return result.body.blocked === false
    ? { blocked: false }
    : { error: "serverError" };
}

function asBlockedPlayer(value: unknown): BlockedPlayer | null {
  if (!isRecord(value)) return null;
  const { userId, username, displayName, blockedAt } = value;
  const nullableString = (v: unknown): v is string | null =>
    v === null || typeof v === "string";
  if (
    typeof userId !== "string" ||
    !nullableString(username) ||
    !nullableString(displayName) ||
    typeof blockedAt !== "string"
  ) {
    return null;
  }
  return { userId, username, displayName, blockedAt };
}

/**
 * The members the signed-in member has blocked, newest first. A malformed
 * entry is dropped rather than the whole list. `username` and `displayName`
 * are `null` once the member deleted the account or made the profile private;
 * the row is still listed so the block can be removed.
 */
export async function fetchBlockedPlayers(): Promise<
  BlockedPlayer[] | ModerationFailure
> {
  const result = await readMobileJson("/blocks");
  if ("error" in result) return { error: result.error };
  const body = result.body;
  if (!isRecord(body) || !Array.isArray(body.blocks)) {
    return { error: "serverError" };
  }
  return body.blocks.flatMap((b) => asBlockedPlayer(b) ?? []);
}
