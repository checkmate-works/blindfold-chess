'use server';

import { authenticateGuardAndRequireProfile } from '@/lib/auth';
import { canDeleteChunkLink } from '@/lib/chunks/chunk-link-permissions';
import {
  deleteGameChunk,
  getGameChunkForDelete,
  insertGameChunk,
  isLinkableChunkForViewer,
  isLinkableGame,
} from '@/lib/db/game-chunks';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { notifyGameOwnerOfChunkLink } from '@/lib/notifications/game-chunk-link-notification';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { handleServerActionError } from '@/lib/server-action-error';
import { UUID_RE } from '@/lib/validations/uuid';

export type AddGameChunkInput = {
  gameId: string;
  /** Move the chunk is asserted to apply to (0-based ply). */
  ply: number;
  chunkId: string;
};

export type AddGameChunkResponse =
  { success: true; id: string; createdAt: string } | { success: false; error: string };

export type DeleteGameChunkResponse = { success: true } | { success: false; error: string };

/**
 * Link a chunk to a shared game's move (members-only). Any signed-in member
 * may suggest a link; it is deduped by the (game, ply, chunk) unique
 * constraint, so a repeat link surfaces as `already_linked` rather than an error.
 *
 * @design the target game is resolved, not taken on trust
 * `gameId` arrives from the client, and the `game_id` foreign key only asks
 * that SOME game exist. `isLinkableGame` asks what this surface actually
 * implies — that the game is one the site will serve — so a stale or guessed
 * id cannot attach a suggestion to a game that 404s, nor make
 * `notifyGameOwnerOfChunkLink` ping an owner about one they unpublished or
 * deleted. That holds for the game's own author as well: the detail page
 * shows them no more than anyone else, so a game they have not published is
 * no more linkable for them. `not_found` is the same answer the
 * repertoire-side action gives for an unreachable parent.
 *
 * Eligible chunks are the published catalog plus the caller's own drafts —
 * see `linkableChunkPredicate`. The check re-asserts server-side what
 * `getLinkableChunkOptionsForViewer` already filtered for the picker.
 */
export async function addGameChunkAction(input: AddGameChunkInput): Promise<AddGameChunkResponse> {
  try {
    if (
      !input ||
      typeof input.gameId !== 'string' ||
      !UUID_RE.test(input.gameId) ||
      typeof input.chunkId !== 'string' ||
      !UUID_RE.test(input.chunkId)
    ) {
      return { success: false, error: 'invalid_input' };
    }
    if (!Number.isInteger(input.ply) || input.ply < 0) {
      return { success: false, error: 'invalid_input' };
    }

    const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.linkGameChunk);
    if ('error' in guardResult) return { success: false, error: guardResult.error };
    const { user } = guardResult;

    // A link is a public suggestion under the caller's name on someone
    // else's game, so it needs acceptance of the current terms.
    const termsError = await requireCurrentTermsAcceptance(user.id);
    if (termsError) return { success: false, ...termsError };

    if (!(await isLinkableGame(input.gameId))) {
      return { success: false, error: 'not_found' };
    }

    if (!(await isLinkableChunkForViewer(input.chunkId, user.id))) {
      return { success: false, error: 'chunk_not_available' };
    }

    const row = await insertGameChunk({
      gameId: input.gameId,
      ply: input.ply,
      chunkId: input.chunkId,
      suggestedById: user.id,
    });
    if (!row) return { success: false, error: 'already_linked' };

    // Only a link that actually landed notifies — a deduped repeat would
    // otherwise let anyone re-ping the owner by re-submitting the same pair.
    notifyGameOwnerOfChunkLink({
      actorId: user.id,
      gameId: input.gameId,
      ply: input.ply,
      chunkId: input.chunkId,
    });

    return { success: true, id: row.id, createdAt: row.createdAt.toISOString() };
  } catch (error) {
    return handleServerActionError(error, '[addGameChunkAction]');
  }
}

/**
 * Remove a chunk link (members-only). Allowed for whoever added it OR the
 * game's registered owner.
 */
export async function deleteGameChunkAction(id: string): Promise<DeleteGameChunkResponse> {
  try {
    if (typeof id !== 'string' || !UUID_RE.test(id)) {
      return { success: false, error: 'invalid_input' };
    }

    const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.linkGameChunk);
    if ('error' in guardResult) return { success: false, error: guardResult.error };
    const { user } = guardResult;

    const link = await getGameChunkForDelete(id);
    if (!link) return { success: false, error: 'not_found' };
    if (!canDeleteChunkLink({ ...link, parentOwnerId: link.gameAuthorId }, user.id)) {
      return { success: false, error: 'forbidden' };
    }

    await deleteGameChunk(id);
    return { success: true };
  } catch (error) {
    return handleServerActionError(error, '[deleteGameChunkAction]');
  }
}
