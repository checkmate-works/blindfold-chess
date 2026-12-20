/**
 * Writing comments on published games: posting a comment or a reply, editing
 * and deleting one's own, and liking one.
 *
 * @design One core, two entry points. The web's Server Actions
 * (`games/shared/[id]/_actions/game-comments.ts`) and the mobile API's routes
 * (`api/mobile/v1/games/shared/[id]/comments/**`) call these functions once
 * they have authenticated the member in their own way (cookie session or
 * bearer token) and charged the same rate-limit budget (`RATE_LIMITS`).
 * Everything after that — the input rules, the terms check, the parent and
 * ply rules, the game's visibility, the block check, the write and the
 * notification — lives here only, so that the two entry points cannot drift
 * apart on what a member may write, whom it is refused for, or whom it
 * notifies. Publishing a game has the same shape
 * (`publish-game-for-author.ts`).
 *
 * What stays in each entry point: authentication, the rate limit, the
 * profile requirement, the app's narrower rule for which games it may show,
 * and scheduling the immediate text check with `after()`. `after()` needs
 * the request's context, which a function shared with other callers cannot
 * assume, so it is called by the entry point once a write here succeeded.
 *
 * Errors are the web's codes (`invalid_input`, `invalid_body`,
 * `not_found`, `forbidden`, the blocked-word, terms and block errors); the
 * web returns them as they are and the app's routes map them to HTTP
 * statuses with {@link gameCommentWriteErrorStatus}.
 */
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

/** A refused write: one of the codes listed in the module comment. */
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

/**
 * Same body rule as topic posts (required, at most `MAX_CONTENT_LENGTH` once
 * trimmed, no blocked words). An empty or oversized body folds into a single
 * `invalid_body` code: both forms enforce both client-side, so the
 * distinction never reaches a user. A blocked word is the exception — only
 * the server knows the list, so it keeps its own code
 * (`OBJECTIONABLE_CONTENT_ERROR`) and the thread can say why the comment
 * was refused.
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
 * Post `userId`'s comment (or reply) on a published game. A top-level
 * comment is anchored to a move via `ply`; a reply (`parentId` set) inherits
 * its parent's ply, so a whole move's thread stays on one ply — the ply the
 * request sent for a reply is never used.
 *
 * In order, each refusing before anything is written: the input
 * (`invalid_input`, `invalid_body`, the blocked-word error); the current
 * terms, since a comment is text other members read (checked before any
 * lookup); for a reply, a live parent on the same game (`not_found`); the
 * game itself, which must be one the shared-game page serves — for a reply
 * too, since the thread it joins is only as reachable as its game
 * (`not_found`); and a block between the writer and the person the comment
 * addresses (the parent's author for a reply, otherwise the game's owner).
 *
 * The notification mirrors the topic-post comment model: a top-level
 * comment notifies the game's owner as `new_comment_on_topic` (the mutable
 * "comments on your posts" toggle); a reply notifies the parent's author as
 * `reply`. The owner is not re-notified of replies within a thread. Either
 * recipient may be null (an account-less game, an anonymised author), which
 * `createNotification` ignores.
 */
export async function addGameCommentForUser(
  userId: string,
  input: AddGameCommentRequest
): Promise<{ ok: true; comment: AddedGameComment } | GameCommentWriteFailure> {
  if (!input || typeof input.gameId !== 'string' || !UUID_RE.test(input.gameId)) {
    return { ok: false, error: 'invalid_input' };
  }
  const gameId = input.gameId;

  let ply: number | null | undefined =
    input.ply == null
      ? null
      : typeof input.ply === 'number' && Number.isInteger(input.ply) && input.ply >= 0
        ? input.ply
        : undefined;
  if (ply === undefined) return { ok: false, error: 'invalid_input' };

  let parentId: string | null = null;
  if (input.parentId != null) {
    if (typeof input.parentId !== 'string' || !UUID_RE.test(input.parentId)) {
      return { ok: false, error: 'invalid_input' };
    }
    parentId = input.parentId;
  }

  const normalized = normalizeBody(input.body);
  if ('error' in normalized) return { ok: false, error: normalized.error };
  const { body } = normalized;

  const termsError = await requireCurrentTermsAcceptance(userId);
  if (termsError) return { ok: false, error: termsError.error };

  let parentAuthorId: string | null = null;
  if (parentId !== null) {
    const parent = await getGameCommentParent(parentId);
    if (!parent || parent.gameId !== gameId) return { ok: false, error: 'not_found' };
    ply = parent.ply;
    parentAuthorId = parent.authorId;
  }

  // `undefined` means missing, deleted or not public; `null` is an
  // account-less game.
  const ownerId = await getPublicGameAuthorId(gameId);
  if (ownerId === undefined) return { ok: false, error: 'not_found' };

  const blocked = await assertNotBlocked(userId, parentId === null ? ownerId : parentAuthorId);
  if (blocked) return { ok: false, error: blocked.error };

  const { id, createdAt, updatedAt } = await insertGameComment({
    gameId,
    ply,
    parentId,
    authorId: userId,
    body,
  });

  // `gameId` rides in the metadata, as in a game-comment like's
  // notification, to build the link `/games/shared/{gameId}?comment={id}`.
  if (parentId === null) {
    if (ownerId !== userId) {
      createNotification({
        userId: ownerId,
        actorId: userId,
        type: 'new_comment_on_topic',
        targetType: 'game_comment',
        targetId: id,
        metadata: { gameId },
      });
    }
  } else if (parentAuthorId !== userId) {
    createNotification({
      userId: parentAuthorId,
      actorId: userId,
      type: 'reply',
      targetType: 'game_comment',
      targetId: id,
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
 * `updated_at`, the "(edited)" label). Refused, in order: `invalid_input`
 * for an id that is not a UUID; the body errors of a new comment; the terms
 * — the comment may predate the current terms, and the edit is new text
 * others read; `not_found` for a missing or deleted comment (or one on
 * another game than `scope.gameId`); `forbidden` for someone else's.
 */
export async function editGameCommentForUser(
  userId: string,
  commentId: unknown,
  body: unknown,
  scope: CommentScope = {}
): Promise<{ ok: true; updatedAt: Date } | GameCommentWriteFailure> {
  if (typeof commentId !== 'string' || !UUID_RE.test(commentId)) {
    return { ok: false, error: 'invalid_input' };
  }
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
 * under it keep their place and the web draws a tombstone in its stead. Not
 * gated on the terms, like every deletion: it removes text rather than
 * publishing any. Refused with `invalid_input`, `not_found` and `forbidden`
 * as an edit is.
 */
export async function deleteGameCommentForUser(
  userId: string,
  commentId: unknown,
  scope: CommentScope = {}
): Promise<{ ok: true } | GameCommentWriteFailure> {
  if (typeof commentId !== 'string' || !UUID_RE.test(commentId)) {
    return { ok: false, error: 'invalid_input' };
  }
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
 * `targetId`). The web's toggle uses it as is; a deleted comment's like is
 * still recorded there, without a notification.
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
 * Set `userId`'s like on the comment `commentId` of game `gameId` to `liked`:
 * the app likes with `POST` and takes it back with `DELETE`, and asking for
 * the state the like is already in changes nothing, so a retried request
 * cannot undo itself. A fresh like notifies the author and is refused on a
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
): Promise<{ liked: boolean; likeCount: number } | { error: string }> {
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
 * The top-level comment of the thread that `parentId` belongs to: the
 * `threadId` the app files a new reply under. Walks up `parent_id`, through
 * deleted comments too — a soft delete keeps the row, so the chain is never
 * broken by one.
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
