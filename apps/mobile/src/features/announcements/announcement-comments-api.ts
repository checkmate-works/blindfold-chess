import type {
  MobileAnnouncementComment,
  MobileAnnouncementCommentRequest,
  MobileLeaderboardPlayer,
} from "@blindfold-chess/features/mobile-api";

import { callMobileApi, failureCodeOf } from "../../auth/api-client";
import { isRecord } from "../../auth/json-guards";
import { readMobileJson } from "../../auth/read-mobile-json";

export type AnnouncementComment = MobileAnnouncementComment;

function asPlayer(value: unknown): MobileLeaderboardPlayer | null {
  if (!isRecord(value)) return null;
  const { userId, username, displayName } = value;
  if (
    typeof userId !== "string" ||
    typeof username !== "string" ||
    (displayName !== null && typeof displayName !== "string")
  ) {
    return null;
  }
  const avatarUrl =
    typeof value.avatarUrl === "string" ? value.avatarUrl : null;
  return { userId, username, displayName, avatarUrl };
}

/**
 * One comment of the answer, or `null` when it is not of the expected shape.
 *
 * The comment and its author are rebuilt from the fields the app draws, as a
 * leaderboard row's member is: a field the server may add later is not
 * carried over, so nothing of another member reaches a component but what
 * passed a check when it was written. Another member's comment needs an
 * author the line can name; the viewer's own carries none (the app names the
 * viewer from the account it holds), and one sent anyway is dropped.
 */
function asComment(value: unknown): AnnouncementComment | null {
  if (!isRecord(value)) return null;
  const { id, threadId, body, createdAt, edited, self } = value;
  if (
    typeof id !== "string" ||
    (threadId !== null && typeof threadId !== "string") ||
    typeof body !== "string" ||
    typeof createdAt !== "string" ||
    typeof edited !== "boolean" ||
    typeof self !== "boolean"
  ) {
    return null;
  }
  const author = self ? null : asPlayer(value.author);
  if (!self && author === null) return null;
  return { id, threadId, body, createdAt, edited, author, self };
}

/**
 * The comments under an announcement, as the signed-in member may see them
 * (`GET /announcements/[slug]/comments`): top-level comments oldest first,
 * each followed by its replies oldest first.
 *
 * The call carries the member's token: the server answers only a signed-in
 * member with a username, drops the comments of members either side has
 * blocked and the ones the viewer has reported, and sends only text that
 * passed its content check. The answer is never kept on the device: it is
 * other members' content, and each reading must reflect blocks and
 * deletions made since.
 *
 * Never rejects. "failed" covers no response, a non-2xx (signed out, no
 * username, suspended, an announcement gone), and a 2xx whose body has no
 * comment list. A comment missing a field is dropped rather than failing the
 * whole list.
 */
export async function fetchAnnouncementComments(
  slug: string,
  locale: string,
): Promise<AnnouncementComment[] | "failed"> {
  const result = await readMobileJson(
    `/announcements/${encodeURIComponent(slug)}/comments?locale=${encodeURIComponent(locale)}`,
  );
  if ("error" in result) return "failed";
  const body = result.body;
  if (!isRecord(body) || !Array.isArray(body.comments)) return "failed";
  return body.comments.flatMap((c) => asComment(c) ?? []);
}

/** The most a comment may hold once trimmed, as the server counts it. */
export const COMMENT_MAX_LENGTH = 2000;

/**
 * Where a new comment goes: under the announcement itself, or as a reply to
 * one of its comments (`threadId` its top-level comment, `commentId` the
 * comment answered, which may be a reply itself).
 */
export type CommentReplyTarget = NonNullable<
  MobileAnnouncementCommentRequest["replyTo"]
>;

/**
 * Writes the member's comment under the announcement `slug`, or a reply when
 * `replyTo` is given (`POST /announcements/[slug]/comments`), as the web's
 * form does without an attachment. Resolves to the new comment's id, or to
 * `{ error }` with the server's code (`inappropriateContent`,
 * `rateLimited`, `commentNotFound`, …) or the call's own failure
 * (`signedOut`, `offline`, `unavailable`); never rejects.
 *
 * Never retried here: a write that failed after it was stored (an answer
 * lost on the way back) would be stored twice. The screen reads the list
 * again either way, so the member sees whether it went in before sending
 * it again.
 */
export async function postAnnouncementComment(
  slug: string,
  locale: string,
  body: string,
  replyTo?: CommentReplyTarget,
): Promise<{ id: string } | { error: string }> {
  const request: MobileAnnouncementCommentRequest = {
    body,
    ...(replyTo ? { replyTo } : {}),
  };
  const response = await callMobileApi(
    `/announcements/${encodeURIComponent(slug)}/comments?locale=${encodeURIComponent(locale)}`,
    { method: "POST", body: request },
  );
  const error = await failureCodeOf(response);
  if (error !== null || typeof response === "string") {
    return { error: error ?? "serverError" };
  }
  const answer: unknown = await response.json().catch(() => undefined);
  return isRecord(answer) && typeof answer.id === "string"
    ? { id: answer.id }
    : { error: "serverError" };
}

/**
 * The error codes that have words of their own under
 * `announcements.comments.errors.*`. Anything else (`serverError`,
 * `temporarilyUnavailable`, `banned`, …) reads as `generic`.
 */
const COMMENT_ERRORS_WITH_WORDS = [
  "contentTooLong",
  "inappropriateContent",
  "termsAcceptanceRequired",
  "blocked",
  "repliesDisabled",
  "followRequired",
  "rateLimited",
  "commentNotFound",
  "notFound",
  "offline",
] as const;

export type CommentErrorKey =
  `announcements.comments.errors.${(typeof COMMENT_ERRORS_WITH_WORDS)[number] | "generic"}`;

/**
 * The dictionary key of the words for a failed comment.
 *
 * Produces one of announcements.comments.errors.{contentTooLong,
 * inappropriateContent,termsAcceptanceRequired,blocked,repliesDisabled,
 * followRequired,rateLimited,commentNotFound,notFound,offline,generic}.
 */
export function commentErrorKey(code: string): CommentErrorKey {
  const known = COMMENT_ERRORS_WITH_WORDS.find((c) => c === code);
  return `announcements.comments.errors.${known ?? "generic"}`;
}
