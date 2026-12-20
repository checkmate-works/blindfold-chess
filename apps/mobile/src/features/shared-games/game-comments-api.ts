import type {
  MobileGameComment,
  MobileGameCommentCreateRequest,
  MobileGameCommentEditRequest,
  MobileLeaderboardPlayer,
} from "@blindfold-chess/features/mobile-api";

import {
  callMobileApi,
  failureCodeOf,
  type MobileApiInit,
} from "../../auth/api-client";
import { isRecord } from "../../auth/json-guards";
import { writeLike, type LikeWriteResult } from "../likes/likes-api";
import { TERMS_REQUIRED_ERROR } from "./publish-api";

/**
 * Game Comments API (対局へのコメント): reading and writing the comments on a
 * published game (`/api/mobile/v1/games/shared/[id]/comments`).
 *
 * Every call carries the member's token and resolves, never rejects. The
 * list is never kept on the device: it is other members' content, and each
 * reading must reflect the blocks, reports and deletions made since.
 */
export type GameComment = MobileGameComment;

/**
 * A write the server refused, with its code (`moderation.inappropriateContent`,
 * `moderation.blocked`, `notFound`, …), the call's own failure (`signedOut`,
 * `offline`, `unavailable`), or `serverError` when a 2xx answer is not the
 * shape asked for. The screens turn it into words with
 * {@link gameCommentErrorKey}.
 */
export type GameCommentFailure = { readonly error: string };

/**
 * The longest comment the server accepts, once trimmed: the web's
 * `MAX_CONTENT_LENGTH` (`apps/web/src/lib/validations/content.ts`), which no
 * package exports. The server checks it again, so a drift shows as a refusal
 * rather than as a stored oversized text.
 */
export const MAX_COMMENT_LENGTH = 2000;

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

function isPly(value: unknown): value is number | null {
  return (
    value === null ||
    (typeof value === "number" && Number.isInteger(value) && value >= 0)
  );
}

/**
 * One comment of an answer, or `null` when it is not of the expected shape.
 *
 * The comment and its author are rebuilt from the fields the app draws, as a
 * leaderboard row's member is: a field the server may add later is not
 * carried over, so nothing of another member reaches a component but what
 * passed a check when it was written. Another member's comment needs an
 * author the line can name; the viewer's own carries none (the app names the
 * viewer from the account it holds), and one sent anyway is dropped.
 * Another member's comment always counts as checked: the server sends it
 * only once the check passed it.
 */
export function asGameComment(value: unknown): GameComment | null {
  if (!isRecord(value)) return null;
  const {
    id,
    ply,
    parentId,
    threadId,
    body,
    createdAt,
    edited,
    likeCount,
    liked,
    self,
    checked,
  } = value;
  if (
    typeof id !== "string" ||
    !isPly(ply) ||
    (parentId !== null && typeof parentId !== "string") ||
    (threadId !== null && typeof threadId !== "string") ||
    typeof body !== "string" ||
    typeof createdAt !== "string" ||
    typeof edited !== "boolean" ||
    typeof likeCount !== "number" ||
    typeof liked !== "boolean" ||
    typeof self !== "boolean"
  ) {
    return null;
  }
  const author = self ? null : asPlayer(value.author);
  if (!self && author === null) return null;
  return {
    id,
    ply,
    parentId,
    threadId,
    body,
    createdAt,
    edited,
    likeCount,
    liked,
    author,
    self,
    checked: self ? checked === true : true,
  };
}

function commentsPath(gameId: string): string {
  return `/games/shared/${encodeURIComponent(gameId)}/comments`;
}

function commentPath(gameId: string, commentId: string): string {
  return `${commentsPath(gameId)}/${encodeURIComponent(commentId)}`;
}

/**
 * The comments on the published game `gameId`, as the signed-in member may
 * see them (`GET /games/shared/[id]/comments`): threads oldest first, each
 * top-level comment followed by its replies oldest first.
 *
 * The server leaves out the comments of members either side has blocked and
 * the ones the viewer has reported, and sends another member's comment only
 * once its text passed the check; the viewer's own comes before that too
 * (`checked: false`).
 *
 * `notFound` when the game is not one this viewer may see (a 404). `failed`
 * covers no response, any other non-2xx, and a 2xx whose body has no
 * comment list. A comment missing a field is dropped rather than failing the
 * whole list.
 */
export async function fetchGameComments(
  gameId: string,
): Promise<GameComment[] | "notFound" | "failed"> {
  const response = await callMobileApi(commentsPath(gameId));
  if (typeof response === "string") return "failed";
  if (response.status === 404) return "notFound";
  if (!response.ok) return "failed";
  const body: unknown = await response.json().catch(() => undefined);
  if (!isRecord(body) || !Array.isArray(body.comments)) return "failed";
  return body.comments.flatMap((c) => asGameComment(c) ?? []);
}

/**
 * Sends a write and reads its 2xx JSON body (`undefined` when it has none);
 * the error code otherwise. The write routes answer a refusal with a code in
 * a non-2xx body, which `failureCodeOf` reads.
 */
async function write(
  path: string,
  init: MobileApiInit,
): Promise<{ body: unknown } | GameCommentFailure> {
  const response = await callMobileApi(path, init);
  const error = await failureCodeOf(response);
  if (error !== null || typeof response === "string") {
    return { error: error ?? "serverError" };
  }
  return { body: await response.json().catch(() => undefined) };
}

/** What a new comment is about: a move or the whole game, or a comment it answers. */
export type NewGameComment =
  | { readonly ply: number | null; readonly parentId?: undefined }
  | { readonly parentId: string; readonly ply?: undefined };

/**
 * Posts a comment on `gameId` (`POST /games/shared/[id]/comments`), on a
 * move (`ply`, the 0-based index of the move), on the whole game
 * (`ply: null`), or as a reply (`parentId`; the server gives it its
 * parent's ply). Resolves to the comment as the viewer now sees it
 * (`self: true`, `checked: false`), which the screen adds to its list
 * without waiting for a reading.
 */
export async function createGameComment(
  gameId: string,
  target: NewGameComment,
  body: string,
): Promise<{ readonly comment: GameComment } | GameCommentFailure> {
  const request: MobileGameCommentCreateRequest =
    target.parentId !== undefined
      ? { body: body.trim(), parentId: target.parentId }
      : { body: body.trim(), ply: target.ply };
  const result = await write(commentsPath(gameId), {
    method: "POST",
    body: request,
  });
  if ("error" in result) return result;
  const comment = isRecord(result.body)
    ? asGameComment(result.body.comment)
    : null;
  return comment ? { comment } : { error: "serverError" };
}

/**
 * Replaces the text of the viewer's own comment
 * (`PATCH /games/shared/[id]/comments/[commentId]`); `notFound` when it is
 * not theirs or no longer there. Resolves to the comment as it now stands:
 * the server's, when its answer carries one, otherwise `comment` with the
 * new text, marked edited and unchecked (an edit is checked again before
 * other members see it).
 */
export async function editGameComment(
  gameId: string,
  comment: GameComment,
  body: string,
): Promise<{ readonly comment: GameComment } | GameCommentFailure> {
  const request: MobileGameCommentEditRequest = { body: body.trim() };
  const result = await write(commentPath(gameId, comment.id), {
    method: "PATCH",
    body: request,
  });
  if ("error" in result) return result;
  const answered = isRecord(result.body)
    ? asGameComment(result.body.comment)
    : null;
  return {
    comment: answered ?? {
      ...comment,
      body: request.body,
      edited: true,
      checked: false,
    },
  };
}

/**
 * Deletes the viewer's own comment
 * (`DELETE /games/shared/[id]/comments/[commentId]`). `notFound` when it is
 * not theirs; one already gone counts as deleted, as the screen only has to
 * take it off.
 */
export async function deleteGameComment(
  gameId: string,
  commentId: string,
): Promise<{ readonly ok: true } | GameCommentFailure> {
  const result = await write(commentPath(gameId, commentId), {
    method: "DELETE",
  });
  return "error" in result ? result : { ok: true };
}

/**
 * Likes (`liked: true`, `POST`) or unlikes (`DELETE`) a comment
 * (`/games/shared/[id]/comments/[commentId]/like`). The route has no toggle
 * and no read: the caller says which way, from the heart it drew, and the
 * like and its total come with the comment list.
 */
export function likeGameComment(
  gameId: string,
  commentId: string,
  liked: boolean,
): Promise<LikeWriteResult> {
  return writeLike(
    `${commentPath(gameId, commentId)}/like`,
    liked ? "POST" : "DELETE",
  );
}

/** Server codes → their words under `sharedGames.comments.errors.*`. */
type GameCommentErrorWord =
  | "inappropriate"
  | "termsRequired"
  | "blocked"
  | "invalidBody"
  | "profileRequired"
  | "signedOut"
  | "forbidden"
  | "rateLimited"
  | "notFound"
  | "offline"
  | "generic";

const ERROR_WORDS: ReadonlyMap<string, GameCommentErrorWord> = new Map<
  string,
  GameCommentErrorWord
>([
  ["moderation.inappropriateContent", "inappropriate"],
  [TERMS_REQUIRED_ERROR, "termsRequired"],
  ["termsVersionMismatch", "termsRequired"],
  ["moderation.blocked", "blocked"],
  ["invalid_body", "invalidBody"],
  ["profileRequired", "profileRequired"],
  ["signedOut", "signedOut"],
  ["forbidden", "forbidden"],
  ["banned", "forbidden"],
  ["rateLimited", "rateLimited"],
  ["notFound", "notFound"],
  ["not_found", "notFound"],
  ["offline", "offline"],
]);

export type GameCommentErrorKey =
  `sharedGames.comments.errors.${GameCommentErrorWord}`;

/**
 * The dictionary key of the words for a comment's post, edit or deletion
 * failure. Every code without words of its own (`invalid_input`,
 * `serverError`, …) reads as `generic`: the player can do nothing about it
 * but try again.
 *
 * Produces one of sharedGames.comments.errors.{inappropriate,termsRequired,
 * blocked,invalidBody,profileRequired,signedOut,forbidden,rateLimited,
 * notFound,offline,generic}.
 */
export function gameCommentErrorKey(code: string): GameCommentErrorKey {
  return `sharedGames.comments.errors.${ERROR_WORDS.get(code) ?? "generic"}`;
}
