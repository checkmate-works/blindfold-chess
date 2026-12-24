/**
 * Writing comments on published games: posting a comment or a reply, editing
 * and deleting one's own, and liking one.
 *
 * @design One core, two entry points. The web's Server Actions and the mobile
 * API's routes call these functions once they have authenticated the member
 * in their own way (cookie session or bearer token) and charged the same
 * rate-limit budget. Every rule after that lives here only, so that the two
 * cannot drift apart on what a member may write, whom it is refused for, or
 * whom it notifies.
 *
 * Authentication, the rate limit, the profile requirement and the app's
 * narrower rule for which games it may show stay in each entry point, and so
 * does scheduling the immediate text check: `after()` needs the request's
 * context, which a function shared with other callers cannot assume.
 *
 * Errors are the web's codes; the web returns them as they are and the app's
 * routes map them to HTTP statuses with {@link gameCommentWriteErrorStatus}.
 */
import { isNonNegativeInteger } from '@blindfold-chess/features/common';
import { eq } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import {
  GAME_COMMENT_LIKE_TARGET,
  editGameComment,
  getGameCommentAuthorId,
  getGameCommentParent,
  getGameCommentTarget,
  insertGameComment,
  softDeleteGameComment,
} from '@/lib/db/game-comments';
import { getPublicGameAuthorId } from '@/lib/db/games-read';
import type { ToggleLikeResult } from '@/lib/db/like-actions';
import { type EntityLikeTarget, toggleEntityLikeForUser } from '@/lib/db/like-actions';
import { getLikeMeta } from '@/lib/db/like-queries';
import { gameComments } from '@/lib/db/schema';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { assertNotBlocked } from '@/lib/moderation/block';
import { MODERATION_BLOCKED_ERROR } from '@/lib/moderation/blocked-error';
import { createNotification } from '@/lib/notifications/notification';
import { OBJECTIONABLE_CONTENT_ERROR, validateContentValue } from '@/lib/validations/content';
import { UUID_RE } from '@/lib/validations/uuid';

/** A refused write, as one of the web's error codes. */
export type GameCommentWriteFailure = { ok: false; error: string };

/** The request to post a comment, as received; every field is checked here. */
export type AddGameCommentRequest = {
  gameId: unknown;
  /** Move the comment is about (0-based ply), or null for the whole game. Ignored for a reply. */
  ply?: unknown;
  /** The comment this one answers; absent or null for a top-level comment. */
  parentId?: unknown;
  body: unknown;
};

/** A comment as it was stored. */
export type AddedGameComment = {
  id: string;
  gameId: string;
  /** The parent's ply for a reply, whatever the request said. */
  ply: number | null;
  parentId: string | null;
  /** Trimmed, as stored. */
  body: string;
  createdAt: Date;
  updatedAt: Date;
};

/** Narrows an edit or delete to the comments of one game (the app's URLs name both). */
type CommentScope = { gameId?: string };

const isUuid = (value: unknown): value is string =>
  typeof value === 'string' && UUID_RE.test(value);

/** A move of the game as a 0-based ply. */
const isPly = isNonNegativeInteger;

/**
 * The topic posts' body rule. An empty or oversized body folds into a single
 * `invalid_body` code: both forms enforce both client-side, so the
 * distinction never reaches a user. A blocked word keeps its own code — only
 * the server knows the list, so the thread can say why the comment was
 * refused.
 */
function normalizeBody(body: unknown): { body: string } | { error: string } {
  const result = validateContentValue(body);
  if (!('error' in result)) return { body: result.content };
  return {
    error:
      result.error === OBJECTIONABLE_CONTENT_ERROR ? OBJECTIONABLE_CONTENT_ERROR : 'invalid_body',
  };
}

/**
 * Post `userId`'s comment (or reply) on a published game, writing nothing
 * when any check refuses. A reply inherits its parent's ply, so a whole
 * move's thread stays on one ply — the ply the request sent for a reply is
 * never used.
 *
 * The current terms are required before any lookup: a comment is text other
 * members read. A reply's game must be public too, since the thread it joins
 * is only as reachable as its game.
 *
 * The notification mirrors the topic-post comment model: a top-level
 * comment notifies the game's owner as `new_comment_on_topic` (the mutable
 * "comments on your posts" toggle); a reply notifies the parent's author as
 * `reply`, and the owner is not re-notified of replies within a thread. The
 * addressee may be null (an account-less game, an anonymised author), and
 * then nobody is notified.
 */
export async function addGameCommentForUser(
  userId: string,
  input: AddGameCommentRequest
): Promise<{ ok: true; comment: AddedGameComment } | GameCommentWriteFailure> {
  if (!input || !isUuid(input.gameId)) return { ok: false, error: 'invalid_input' };
  const gameId = input.gameId;

  if (input.ply != null && !isPly(input.ply)) return { ok: false, error: 'invalid_input' };
  let ply: number | null = isPly(input.ply) ? input.ply : null;

  if (input.parentId != null && !isUuid(input.parentId)) {
    return { ok: false, error: 'invalid_input' };
  }
  const parentId: string | null = isUuid(input.parentId) ? input.parentId : null;
  const isReply = parentId !== null;

  const normalized = normalizeBody(input.body);
  if ('error' in normalized) return { ok: false, error: normalized.error };
  const { body } = normalized;

  const termsError = await requireCurrentTermsAcceptance(userId);
  if (termsError) return { ok: false, error: termsError.error };

  let parentAuthorId: string | null = null;
  if (isReply) {
    const parent = await getGameCommentParent(parentId);
    if (!parent || parent.gameId !== gameId) return { ok: false, error: 'not_found' };
    ply = parent.ply;
    parentAuthorId = parent.authorId;
  }

  const ownerId = await getPublicGameAuthorId(gameId);
  const gameIsPublic = ownerId !== undefined;
  if (!gameIsPublic) return { ok: false, error: 'not_found' };

  const addresseeId = isReply ? parentAuthorId : ownerId;
  const blocked = await assertNotBlocked(userId, addresseeId);
  if (blocked) return { ok: false, error: blocked.error };

  const { id, createdAt, updatedAt } = await insertGameComment({
    gameId,
    ply,
    parentId,
    authorId: userId,
    body,
  });

  if (addresseeId !== userId) {
    createNotification({
      userId: addresseeId,
      actorId: userId,
      type: isReply ? 'reply' : 'new_comment_on_topic',
      targetType: 'game_comment',
      targetId: id,
      // To build the link `/games/shared/{gameId}?comment={id}`.
      metadata: { gameId },
    });
  }

  return { ok: true, comment: { id, gameId, ply, parentId, body, createdAt, updatedAt } };
}

/**
 * The author of the live comment `commentId`, or `undefined` when there is
 * none — within `scope.gameId` when it is given. `null` is a comment whose
 * author's account is gone.
 */
async function liveCommentAuthorId(
  commentId: string,
  scope: CommentScope
): Promise<string | null | undefined> {
  if (scope.gameId === undefined) return getGameCommentAuthorId(commentId);
  const target = await getGameCommentTarget(commentId);
  return target && target.gameId === scope.gameId ? target.authorId : undefined;
}

/**
 * Replace the body of `userId`'s own comment in place (which bumps
 * `updated_at`, the "(edited)" label), under a new comment's body rule. The
 * current terms are required even though the comment may predate them: the
 * edit is new text others read. A missing or deleted comment, or one on
 * another game than `scope.gameId`, is `not_found`; someone else's is
 * `forbidden`.
 */
export async function editGameCommentForUser(
  userId: string,
  commentId: unknown,
  body: unknown,
  scope: CommentScope = {}
): Promise<{ ok: true; updatedAt: Date } | GameCommentWriteFailure> {
  if (!isUuid(commentId)) return { ok: false, error: 'invalid_input' };
  const normalized = normalizeBody(body);
  if ('error' in normalized) return { ok: false, error: normalized.error };

  const termsError = await requireCurrentTermsAcceptance(userId);
  if (termsError) return { ok: false, error: termsError.error };

  const authorId = await liveCommentAuthorId(commentId, scope);
  if (authorId === undefined) return { ok: false, error: 'not_found' };
  if (authorId !== userId) return { ok: false, error: 'forbidden' };

  const result = await editGameComment(commentId, normalized.body);
  if (!result) return { ok: false, error: 'not_found' };
  return { ok: true, updatedAt: result.updatedAt };
}

/**
 * Delete `userId`'s own comment. A soft delete: the row stays, so replies
 * under it keep their place. Not gated on the terms, like every deletion: it
 * removes text rather than publishing any.
 */
export async function deleteGameCommentForUser(
  userId: string,
  commentId: unknown,
  scope: CommentScope = {}
): Promise<{ ok: true } | GameCommentWriteFailure> {
  if (!isUuid(commentId)) return { ok: false, error: 'invalid_input' };
  const authorId = await liveCommentAuthorId(commentId, scope);
  if (authorId === undefined) return { ok: false, error: 'not_found' };
  if (authorId !== userId) return { ok: false, error: 'forbidden' };

  await softDeleteGameComment(commentId);
  return { ok: true };
}

/**
 * The like target of a game comment for the generic like machinery
 * (`target_type = 'game_comment'`): the owner is the comment's author, and
 * the game id rides in the notification so it can link to
 * `/games/shared/{gameId}?comment={commentId}` (the comment id is its
 * `targetId`). Used as is, it still records a deleted comment's like, without
 * a notification; {@link setGameCommentLikeForUser} refuses one.
 */
export function gameCommentLikeTarget(commentId: string): EntityLikeTarget<string> {
  return {
    id: commentId,
    fieldName: 'commentId',
    targetType: GAME_COMMENT_LIKE_TARGET,
    fetchOwner: async (id) => {
      const target = await getGameCommentTarget(id);
      return target ? { userId: target.authorId, extra: target.gameId } : null;
    },
    notificationMeta: (_id, gameId) => ({ gameId }),
  };
}

/**
 * The author of a comment that may be liked from the app: live, on the game
 * `gameId`, and that game still public. `undefined` for any other.
 */
async function likeableCommentAuthor(
  gameId: string,
  commentId: string
): Promise<{ authorId: string | null } | undefined> {
  if (!UUID_RE.test(commentId)) return undefined;
  const target = await getGameCommentTarget(commentId);
  if (!target || target.gameId !== gameId) return undefined;
  if ((await getPublicGameAuthorId(gameId)) === undefined) return undefined;
  return { authorId: target.authorId };
}

/**
 * Set `userId`'s like on the comment `commentId` of game `gameId` to `liked`.
 * Asking for the state the like is already in changes nothing, so a retried
 * request cannot undo itself. A fresh like notifies the author and is refused on a
 * block, as the web's toggle is.
 *
 * Only a live comment on a public game may be liked (`notFound` otherwise),
 * and nothing is recorded for one that is not. The caller has authenticated
 * the member, charged the like rate limit and checked their profile.
 */
export async function setGameCommentLikeForUser(
  userId: string,
  gameId: string,
  commentId: string,
  liked: boolean
): Promise<ToggleLikeResult> {
  const target = await likeableCommentAuthor(gameId, commentId);
  if (!target) return { error: 'notFound' };

  const current = await getLikeMeta(GAME_COMMENT_LIKE_TARGET, commentId, userId);
  if (current.likedByMe === liked) return { liked, likeCount: current.likeCount };

  return toggleEntityLikeForUser(userId, {
    ...gameCommentLikeTarget(commentId),
    fetchOwner: async () => ({ userId: target.authorId, extra: gameId }),
    missingTarget: 'reject',
  });
}

/** Replies are nested without a depth limit; this bounds the walk should a cycle ever exist. */
const MAX_THREAD_DEPTH = 100;

/**
 * The top-level comment of the thread that `parentId` belongs to. Walks up
 * `parent_id`, through deleted comments too — a soft delete keeps the row, so
 * the chain is never broken by one.
 */
export async function getGameCommentThreadId(parentId: string): Promise<string> {
  let current = parentId;
  for (let depth = 0; depth < MAX_THREAD_DEPTH; depth++) {
    const [row] = await db
      .select({ parentId: gameComments.parentId })
      .from(gameComments)
      .where(eq(gameComments.id, current))
      .limit(1);
    if (!row || row.parentId === null) return current;
    current = row.parentId;
  }
  return current;
}

/**
 * How the app's comment routes answer a refused write: 404 `notFound` for a
 * missing comment, parent or game and for someone else's comment alike, so
 * the app cannot learn that another member's comment exists; 403 for the
 * terms and for a block; 422 with the code as is for the input and
 * blocked-word errors, which the app shows rather than retries.
 */
export function gameCommentWriteErrorStatus(error: string): { error: string; status: number } {
  if (error === 'not_found' || error === 'forbidden') return { error: 'notFound', status: 404 };
  if (error === TERMS_ACCEPTANCE_REQUIRED_ERROR || error === MODERATION_BLOCKED_ERROR) {
    return { error, status: 403 };
  }
  return { error, status: 422 };
}
