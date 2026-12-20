'use server';

import { after } from 'next/server';

import { authenticateGuardAndRequireProfile } from '@/lib/auth';
import { checkGameCommentTextNow } from '@/lib/content/check-unchecked-game-comment-texts';
import { performEntityToggleLike } from '@/lib/db/like-actions';
import type { ToggleLikeResult } from '@/lib/db/like-actions';
import {
  addGameCommentForUser,
  deleteGameCommentForUser,
  editGameCommentForUser,
  gameCommentLikeTarget,
} from '@/lib/games/game-comment-writes';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { handleServerActionError } from '@/lib/server-action-error';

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
 * Post an advice comment (or reply) on a shared game (members-only). This
 * entry point authenticates and rate-limits the member, and schedules the
 * text check of the new comment once the response is out; the rules of the
 * write itself are `addGameCommentForUser`, which the mobile API calls too.
 */
export async function addGameCommentAction(
  input: AddGameCommentInput
): Promise<AddGameCommentResponse> {
  try {
    const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.createGameComment);
    if ('error' in guardResult) return { success: false, error: guardResult.error };

    const result = await addGameCommentForUser(guardResult.user.id, input);
    if (!result.ok) return { success: false, error: result.error };

    const { id, createdAt, updatedAt } = result.comment;
    after(() => checkGameCommentTextNow(id));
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

/**
 * Edit one's own advice comment in place (members-only; the rules are
 * `editGameCommentForUser`). The edited text is checked again once the
 * response is out.
 */
export async function editGameCommentAction(
  commentId: string,
  body: string
): Promise<EditGameCommentResponse> {
  try {
    const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.editGameComment);
    if ('error' in guardResult) return { success: false, error: guardResult.error };

    const result = await editGameCommentForUser(guardResult.user.id, commentId, body);
    if (!result.ok) return { success: false, error: result.error };

    after(() => checkGameCommentTextNow(commentId));
    return { success: true, updatedAt: result.updatedAt.toISOString() };
  } catch (error) {
    return handleServerActionError(error, '[editGameCommentAction]');
  }
}

/** Delete one's own advice comment (members-only; `deleteGameCommentForUser`). */
export async function deleteGameCommentAction(
  commentId: string
): Promise<DeleteGameCommentResponse> {
  try {
    const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.createGameComment);
    if ('error' in guardResult) return { success: false, error: guardResult.error };

    const result = await deleteGameCommentForUser(guardResult.user.id, commentId);
    return result.ok ? { success: true } : { success: false, error: result.error };
  } catch (error) {
    return handleServerActionError(error, '[deleteGameCommentAction]');
  }
}

/**
 * Toggle a like on a shared-game comment. Reuses the generic polymorphic
 * like machinery under `target_type = 'game_comment'`
 * (`gameCommentLikeTarget`), notifying the comment's author.
 */
export async function toggleGameCommentLikeAction(
  commentId: string,
  _locale: string
): Promise<ToggleLikeResult> {
  try {
    return await performEntityToggleLike(gameCommentLikeTarget(commentId));
  } catch (error) {
    return handleServerActionError(error, '[toggleGameCommentLikeAction]');
  }
}
