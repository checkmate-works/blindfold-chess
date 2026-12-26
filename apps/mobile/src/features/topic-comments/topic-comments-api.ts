import { isNonNegativeInteger } from "@blindfold-chess/features/common";
import type {
  MobilePostAttachments,
  MobileTopicComment,
  MobileTopicCommentEditRequest,
  MobileTopicCommentRequest,
} from "@blindfold-chess/features/mobile-api";

import { isRecord, parseMobilePlayer } from "../../auth/json-guards";
import {
  createMobileRecord,
  readMobileJson,
  requestMobileJson,
} from "../../auth/read-mobile-json";
import { writeLike, type LikeWriteResult } from "../likes/likes-api";

/**
 * Topic Comments API (トピックのコメント): reading and writing the comments
 * of one topic, whatever the topic is (an announcement, a chunk, a problem,
 * a post under a square or an opening). Every topic's routes
 * have the same shape under its own path:
 *
 * - `GET  <path>` the list, `POST <path>` a new comment or reply
 * - `PATCH / DELETE <path>/<commentId>` the viewer's own comment
 * - `POST / DELETE <path>/<commentId>/like` the viewer's like
 *
 * Every call carries the member's token and resolves, never rejects. The
 * list is never kept on the device: it is other members' content, and each
 * reading must reflect the blocks, reports and deletions made since.
 */
export type TopicComment = MobileTopicComment & {
  readonly likeCount: number;
  readonly liked: boolean;
  readonly checked: boolean;
};

/**
 * Which topic's comments: the path of its comment list under
 * `/api/mobile/v1` (`/announcements/<slug>/comments`), and the query every
 * call on it carries, without the `?` (`locale=ja` for a topic that exists
 * per language; left out otherwise). Build one per kind of topic beside its
 * screen, as `announcementCommentTopic` does.
 */
export type CommentTopic = {
  readonly path: string;
  readonly query?: string;
  /**
   * The comments may give a solution away (a puzzle's), so the composer asks
   * whether this one does. What was marked is drawn covered on any topic.
   */
  readonly hasSpoilers?: boolean;
};

/** The comments of the announcement `slug`, in the language the app reads it in. */
export function announcementCommentTopic(
  slug: string,
  locale: string,
): CommentTopic {
  return {
    path: `/announcements/${encodeURIComponent(slug)}/comments`,
    query: `locale=${encodeURIComponent(locale)}`,
  };
}

/** A stable name for the topic: what an answer or a draft is kept under. */
export function commentTopicKey(topic: CommentTopic): string {
  return `${topic.path}?${topic.query ?? ""}`;
}

function topicUrl(topic: CommentTopic, suffix = ""): string {
  return `${topic.path}${suffix}${topic.query ? `?${topic.query}` : ""}`;
}

function commentUrl(
  topic: CommentTopic,
  commentId: string,
  suffix = "",
): string {
  return topicUrl(topic, `/${encodeURIComponent(commentId)}${suffix}`);
}

/**
 * The attachments of an answer's comment, rebuilt from the fields the app
 * draws; `undefined` when there is nothing to draw. A position or a game of
 * an unexpected shape is not drawn, and the comment then says it has an
 * attachment the app cannot show, as for an image.
 */
function asAttachments(value: unknown): MobilePostAttachments | undefined {
  if (!isRecord(value)) return undefined;
  const { position, game } = value;
  let dropped = false;
  const out: {
    position?: { fen: string };
    game?: { startingFen: string | null; moves: string[] };
  } = {};
  if (position !== undefined) {
    if (isRecord(position) && typeof position.fen === "string") {
      out.position = { fen: position.fen };
    } else dropped = true;
  }
  if (game !== undefined) {
    if (
      isRecord(game) &&
      (game.startingFen === null || typeof game.startingFen === "string") &&
      Array.isArray(game.moves) &&
      game.moves.every((m): m is string => typeof m === "string")
    ) {
      out.game = { startingFen: game.startingFen, moves: game.moves };
    } else dropped = true;
  }
  const hasOther = value.hasOther === true || dropped;
  if (!out.position && !out.game && !hasOther) return undefined;
  return { ...out, hasOther };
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
 *
 * The like's fields are absent from a server older than likes on comments
 * and read as none. Another member's comment always counts as checked (the
 * server sends it only once the check passed it); the viewer's own is
 * checked unless the server says it is not.
 */
export function asTopicComment(value: unknown): TopicComment | null {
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
  const author = self ? null : (parseMobilePlayer(value.author) ?? null);
  if (!self && author === null) return null;
  const attachments = asAttachments(value.attachments);
  return {
    id,
    threadId,
    body,
    createdAt,
    edited,
    author,
    self,
    likeCount: isNonNegativeInteger(value.likeCount) ? value.likeCount : 0,
    liked: value.liked === true,
    checked: self ? value.checked !== false : true,
    ...(attachments ? { attachments } : {}),
    ...(value.spoiler === true ? { spoiler: true } : {}),
  };
}

/**
 * The comments of `topic`, as the signed-in member may see them
 * (`GET <path>`): top-level comments oldest first, each followed by its
 * replies oldest first.
 *
 * The server answers only a signed-in member with a username, drops the
 * comments of members either side has blocked and the ones the viewer has
 * reported, and sends another member's comment only once its text passed
 * the content check; the viewer's own comes before that too
 * (`checked: false`).
 *
 * Never rejects. "failed" covers no response, a non-2xx (signed out, no
 * username, suspended, a topic gone), and a 2xx whose body has no comment
 * list. A comment missing a field is dropped rather than failing the whole
 * list.
 */
export async function fetchTopicComments(
  topic: CommentTopic,
): Promise<TopicComment[] | "failed"> {
  const result = await readMobileJson(topicUrl(topic));
  if ("error" in result) return "failed";
  const body = result.body;
  if (!isRecord(body) || !Array.isArray(body.comments)) return "failed";
  return body.comments.flatMap((c) => asTopicComment(c) ?? []);
}

/**
 * Where a new comment goes: under the topic itself, or as a reply to one of
 * its comments (`threadId` its top-level comment, `commentId` the comment
 * answered, which may be a reply itself).
 */
export type CommentReplyTarget = NonNullable<
  MobileTopicCommentRequest["replyTo"]
>;

/** A write the server refused, with its code, or the call's own failure. */
export type TopicCommentFailure = { readonly error: string };

/**
 * Writes the member's comment under `topic`, or a reply when `replyTo` is
 * given (`POST <path>`), as the web's form does without an attachment.
 * `spoiler` marks it as giving the solution away, and is sent only under a
 * topic that has such comments. Resolves to the new comment's id, or to `{ error }` with the server's code
 * (`inappropriateContent`, `rateLimited`, `commentNotFound`, …) or the
 * call's own failure (`signedOut`, `offline`, `unavailable`).
 *
 * Never retried here: a write that failed after it was stored (an answer
 * lost on the way back) would be stored twice. The screen reads the list
 * again either way, so the member sees whether it went in before sending
 * it again.
 */
export async function postTopicComment(
  topic: CommentTopic,
  body: string,
  replyTo?: CommentReplyTarget,
  spoiler = false,
): Promise<{ readonly id: string } | TopicCommentFailure> {
  const request: MobileTopicCommentRequest = {
    body,
    ...(replyTo ? { replyTo } : {}),
    ...(topic.hasSpoilers ? { spoiler } : {}),
  };
  return createMobileRecord(topicUrl(topic), request);
}

/**
 * Replaces the text of the viewer's own comment (`PATCH <path>/<id>`);
 * `commentNotFound` when it is not theirs or no longer there. The edited
 * text is checked again before other members see it, so the screen reads
 * the list again.
 */
export async function editTopicComment(
  topic: CommentTopic,
  commentId: string,
  body: string,
  spoiler = false,
): Promise<{ readonly ok: true } | TopicCommentFailure> {
  const request: MobileTopicCommentEditRequest = {
    body,
    ...(topic.hasSpoilers ? { spoiler } : {}),
  };
  const result = await requestMobileJson(commentUrl(topic, commentId), {
    method: "PATCH",
    body: request,
  });
  return "error" in result ? result : { ok: true };
}

/**
 * Deletes the viewer's own comment (`DELETE <path>/<id>`), with the replies
 * under it no longer shown. One already gone (`commentNotFound`) counts as
 * deleted: the list only has to lose it.
 */
export async function deleteTopicComment(
  topic: CommentTopic,
  commentId: string,
): Promise<{ readonly ok: true } | TopicCommentFailure> {
  const result = await requestMobileJson(commentUrl(topic, commentId), {
    method: "DELETE",
  });
  if ("error" in result && result.error !== "commentNotFound") return result;
  return { ok: true };
}

/**
 * Likes (`liked: true`, `POST`) or unlikes (`DELETE`) a comment
 * (`<path>/<id>/like`). The route has no toggle and no read: the caller says
 * which way, from the heart it drew, so a retried request never flips the
 * like the wrong way; the like and its total come with the comment list.
 */
export function likeTopicComment(
  topic: CommentTopic,
  commentId: string,
  liked: boolean,
): Promise<LikeWriteResult> {
  return writeLike(
    commentUrl(topic, commentId, "/like"),
    liked ? "POST" : "DELETE",
  );
}

/**
 * The error codes that have words of their own under
 * `topicComments.errors.*`. Anything else (`serverError`,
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
  `topicComments.errors.${(typeof COMMENT_ERRORS_WITH_WORDS)[number] | "generic"}`;

/**
 * The dictionary key of the words for a failed comment.
 *
 * Produces one of topicComments.errors.{contentTooLong,
 * inappropriateContent,termsAcceptanceRequired,blocked,repliesDisabled,
 * followRequired,rateLimited,commentNotFound,notFound,offline,generic}.
 */
export function commentErrorKey(code: string): CommentErrorKey {
  // A terms version that changed under the form asks for the same thing.
  const said =
    code === "termsVersionMismatch" ? "termsAcceptanceRequired" : code;
  const known = COMMENT_ERRORS_WITH_WORDS.find((c) => c === said);
  return `topicComments.errors.${known ?? "generic"}`;
}
