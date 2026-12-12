'use server';

import { authenticateGuardAndRequireProfile } from '@/lib/auth';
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
import { performEntityToggleLike } from '@/lib/db/like-actions';
import type { ToggleLikeResult } from '@/lib/db/like-actions';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { assertNotBlocked } from '@/lib/moderation/block';
import { createNotification } from '@/lib/notifications/notification';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { handleServerActionError } from '@/lib/server-action-error';
import { OBJECTIONABLE_CONTENT_ERROR, validateContentValue } from '@/lib/validations/content';
import { UUID_RE } from '@/lib/validations/uuid';

export type AddGameCommentInput = {
  gameId: string;
  /** Move the comment is anchored to (0-based ply), or null for the whole game. */
  ply: number | null;
  /** Parent comment id when this is a reply; the reply inherits the parent's ply. */
  parentId?: string | null;
  body: string;
};

export type AddGameCommentResponse =
  | { success: true; id: string; createdAt: string; updatedAt: string }
  | { success: false; error: string };

export type EditGameCommentResponse =
  { success: true; updatedAt: string } | { success: false; error: string };

export type DeleteGameCommentResponse = { success: true } | { success: false; error: string };

/**
 * Same body rule as topic posts (required, at most `MAX_CONTENT_LENGTH` once
 * trimmed, no blocked words). An empty or oversized body folds into a single
 * `invalid_body` code: the form enforces both client-side, so the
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
 * Post an advice comment (or reply) on a shared game (members-only). A
 * top-level comment is anchored to a move via `ply`; a reply (`parentId` set)
 * inherits its parent's ply so the whole move thread stays on one ply.
 */
export async function addGameCommentAction(
  input: AddGameCommentInput
): Promise<AddGameCommentResponse> {
  try {
    if (!input || typeof input.gameId !== 'string' || !UUID_RE.test(input.gameId)) {
      return { success: false, error: 'invalid_input' };
    }

    let ply =
      input.ply == null
        ? null
        : Number.isInteger(input.ply) && input.ply >= 0
          ? input.ply
          : undefined;
    if (ply === undefined) return { success: false, error: 'invalid_input' };

    let parentId: string | null = null;
    if (input.parentId != null) {
      if (typeof input.parentId !== 'string' || !UUID_RE.test(input.parentId)) {
        return { success: false, error: 'invalid_input' };
      }
      parentId = input.parentId;
    }

    const normalized = normalizeBody(input.body);
    if ('error' in normalized) return { success: false, error: normalized.error };
    const { body } = normalized;

    const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.createGameComment);
    if ('error' in guardResult) return { success: false, error: guardResult.error };
    const { user } = guardResult;

    // A comment is text other members read, so it needs acceptance of the
    // current terms; checked before any lookup or write.
    const termsError = await requireCurrentTermsAcceptance(user.id);
    if (termsError) return { success: false, ...termsError };

    // A reply must target a live comment on the same game; it inherits that
    // comment's ply (authoritative — the client-sent ply is ignored for replies).
    let parentAuthorId: string | null = null;
    if (parentId !== null) {
      const parent = await getGameCommentParent(parentId);
      if (!parent || parent.gameId !== input.gameId) {
        return { success: false, error: 'not_found' };
      }
      ply = parent.ply;
      parentAuthorId = parent.authorId;
    }

    // The game has to be one the shared-game page serves — a reply included,
    // since the thread it joins is only as reachable as its game. `undefined`
    // means missing, deleted or not public; `null` is an account-less game.
    const ownerId = await getPublicGameAuthorId(input.gameId);
    if (ownerId === undefined) return { success: false, error: 'not_found' };

    // The block target: the parent-comment author for a reply, otherwise the
    // game owner (none for an account-less game).
    const blockTarget = parentId === null ? ownerId : parentAuthorId;
    const blocked = await assertNotBlocked(user.id, blockTarget);
    if (blocked) return { success: false, ...blocked };

    const { id, createdAt, updatedAt } = await insertGameComment({
      gameId: input.gameId,
      ply,
      parentId,
      authorId: user.id,
      body,
    });

    // Mirrors the topic-post comment model: a top-level comment notifies the
    // content owner as 'new_comment_on_topic' (the mutable "comments on your
    // posts" toggle); a reply notifies the parent comment's author as
    // 'reply'. The owner is not re-notified of replies within a thread —
    // same as position/chunk comment threads. Both recipients may be null
    // (account-less game / anonymised author); createNotification no-ops.
    if (parentId === null) {
      if (ownerId !== user.id) {
        createNotification({
          userId: ownerId,
          actorId: user.id,
          type: 'new_comment_on_topic',
          targetType: 'game_comment',
          targetId: id,
          // Same shape as game-comment like notifications: gameId rides in
          // metadata to build /games/shared/{gameId}?comment={targetId}.
          metadata: { gameId: input.gameId },
        });
      }
    } else if (parentAuthorId !== user.id) {
      createNotification({
        userId: parentAuthorId,
        actorId: user.id,
        type: 'reply',
        targetType: 'game_comment',
        targetId: id,
        metadata: { gameId: input.gameId },
      });
    }

    return {
      success: true,
      id,
      createdAt: createdAt.toISOString(),
      updatedAt: updatedAt.toISOString(),
    };
  } catch (error) {
    return handleServerActionError(error, '[addGameCommentAction]');
  }
}

/** Edit one's own advice comment in place (members-only; author check). */
export async function editGameCommentAction(
  commentId: string,
  body: string
): Promise<EditGameCommentResponse> {
  try {
    if (typeof commentId !== 'string' || !UUID_RE.test(commentId)) {
      return { success: false, error: 'invalid_input' };
    }
    const normalized = normalizeBody(body);
    if ('error' in normalized) return { success: false, error: normalized.error };

    const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.editGameComment);
    if ('error' in guardResult) return { success: false, error: guardResult.error };
    const { user } = guardResult;

    // Editing rewrites text other members read; comments written before
    // the current terms carry no acceptance of them, so the edit is gated.
    const termsError = await requireCurrentTermsAcceptance(user.id);
    if (termsError) return { success: false, ...termsError };

    const authorId = await getGameCommentAuthorId(commentId);
    if (authorId === undefined) return { success: false, error: 'not_found' };
    if (authorId !== user.id) return { success: false, error: 'forbidden' };

    const result = await editGameComment(commentId, normalized.body);
    if (!result) return { success: false, error: 'not_found' };

    return { success: true, updatedAt: result.updatedAt.toISOString() };
  } catch (error) {
    return handleServerActionError(error, '[editGameCommentAction]');
  }
}

/** Delete one's own advice comment (members-only; author check). */
export async function deleteGameCommentAction(
  commentId: string
): Promise<DeleteGameCommentResponse> {
  try {
    if (typeof commentId !== 'string' || !UUID_RE.test(commentId)) {
      return { success: false, error: 'invalid_input' };
    }

    const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.createGameComment);
    if ('error' in guardResult) return { success: false, error: guardResult.error };
    const { user } = guardResult;

    const authorId = await getGameCommentAuthorId(commentId);
    if (authorId === undefined) return { success: false, error: 'not_found' };
    if (authorId !== user.id) return { success: false, error: 'forbidden' };

    await softDeleteGameComment(commentId);
    return { success: true };
  } catch (error) {
    return handleServerActionError(error, '[deleteGameCommentAction]');
  }
}

/**
 * Toggle a like on a shared-game comment (members-only). Reuses the generic
 * polymorphic like machinery under `target_type = 'game_comment'`, notifying
 * the comment's author.
 */
export async function toggleGameCommentLikeAction(
  commentId: string,
  _locale: string
): Promise<ToggleLikeResult> {
  try {
    return await performEntityToggleLike({
      id: commentId,
      fieldName: 'commentId',
      targetType: GAME_COMMENT_LIKE_TARGET,
      fetchOwner: async (id) => {
        const target = await getGameCommentTarget(id);
        return target ? { userId: target.authorId, extra: target.gameId } : null;
      },
      // Stash the game id so the notification can deep-link to the comment
      // (`/games/shared/{gameId}?comment={commentId}`); the comment id is the
      // notification's targetId.
      notificationMeta: (_id, gameId) => ({ gameId }),
    });
  } catch (error) {
    return handleServerActionError(error, '[toggleGameCommentLikeAction]');
  }
}
