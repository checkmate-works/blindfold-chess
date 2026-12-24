'use server';

import { after } from 'next/server';

import { getOptionalUser } from '@/lib/auth';
import { checkGameTextNow } from '@/lib/content/check-unchecked-game-texts';
import { authorizeGameMutation } from '@/lib/db/games-auth';
import { softDeleteSharedGame, updateSharedGameFields } from '@/lib/db/games-write';
import { MAX_DESCRIPTION_LENGTH, isValidGameTitle } from '@/lib/games/publish-constants';
import { findObjectionableGameText } from '@/lib/games/publish-game-for-author';
import { CURRENT_TERMS_VERSION, TERMS_VERSION_MISMATCH_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { isUserBanned } from '@/lib/moderation/ban';
import { handleServerActionError } from '@/lib/server-action-error';
import { UUID_RE } from '@/lib/validations/uuid';

export type ManageSharedGameResponse = { success: true } | { success: false; error: string };

export type UpdateSharedGameInput = {
  gameId: string;
  title: string;
  acceptedTermsVersion?: string;
  description?: string | null;
  /** Manage token for account-less owners; omitted for registered authors. */
  token?: string;
};

/** Resolve the current session user once for an owner mutation. */
async function currentUserId(): Promise<string | null> {
  const user = await getOptionalUser();
  return user?.id ?? null;
}

/**
 * Owner soft-delete of a shared game. Authorized by session author_id OR the
 * account-less manage token; the game then drops out of all public reads.
 */
export async function deleteSharedGameAction(
  gameId: string,
  token?: string
): Promise<ManageSharedGameResponse> {
  try {
    if (typeof gameId !== 'string' || !UUID_RE.test(gameId)) {
      return { success: false, error: 'invalid_input' };
    }

    const auth = await authorizeGameMutation({
      gameId,
      userId: await currentUserId(),
      token: token ?? null,
    });
    if (auth !== 'ok') return { success: false, error: auth };

    await softDeleteSharedGame(gameId);
    return { success: true };
  } catch (error) {
    return handleServerActionError(error, '[deleteSharedGameAction]');
  }
}

/**
 * Owner edit of a shared game's title / description. The immutable game snapshot
 * (moves, engine, result) is never touched here.
 *
 * The title and description are text other members read, so a signed-in
 * caller must have accepted the current terms. An account-less owner explicitly accepts the
 * displayed version, recorded on the private manage-token row. For the same
 * reason they are held to the block list publishing applies, so editing is no
 * way around it.
 *
 * A suspended member is refused as publishing refuses them
 * (`publishGameForAuthor`). The suspension also stops the session at Supabase
 * Auth, but only when the access token next refreshes, so without this check
 * the member could keep rewriting public text until then. Deleting stays
 * open to them: it only takes their own game out of public view.
 */
export async function updateSharedGameAction(
  input: UpdateSharedGameInput
): Promise<ManageSharedGameResponse> {
  try {
    const { gameId } = input;
    if (typeof gameId !== 'string' || !UUID_RE.test(gameId)) {
      return { success: false, error: 'invalid_input' };
    }

    const title = typeof input.title === 'string' ? input.title.trim() : '';
    if (!isValidGameTitle(title)) {
      return { success: false, error: 'invalid_title' };
    }

    let description: string | null = null;
    if (input.description != null) {
      if (typeof input.description !== 'string')
        return { success: false, error: 'invalid_description' };
      const trimmed = input.description.trim();
      if (trimmed.length > MAX_DESCRIPTION_LENGTH)
        return { success: false, error: 'invalid_description' };
      description = trimmed.length > 0 ? trimmed : null;
    }

    const objectionable = findObjectionableGameText({ title, description });
    if (objectionable) return { success: false, error: objectionable };

    const userId = await currentUserId();
    if (userId !== null) {
      if (await isUserBanned(userId)) return { success: false, error: 'forbidden' };
      const termsError = await requireCurrentTermsAcceptance(userId);
      if (termsError) return { success: false, ...termsError };
    } else if (input.acceptedTermsVersion !== CURRENT_TERMS_VERSION) {
      return { success: false, error: TERMS_VERSION_MISMATCH_ERROR };
    }

    const auth = await authorizeGameMutation({
      gameId,
      userId,
      token: input.token ?? null,
    });
    if (auth !== 'ok') return { success: false, error: auth };

    await updateSharedGameFields(
      gameId,
      { title, description },
      userId === null ? CURRENT_TERMS_VERSION : undefined
    );
    after(() => checkGameTextNow(gameId));
    return { success: true };
  } catch (error) {
    return handleServerActionError(error, '[updateSharedGameAction]');
  }
}
