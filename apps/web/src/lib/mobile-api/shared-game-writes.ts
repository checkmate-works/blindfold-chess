/**
 * The owner's edit and withdrawal of a shared game from the app — the web's
 * `updateSharedGameAction` and `deleteSharedGameAction`, with the same
 * database writes, the same field rules and the same terms check.
 *
 * Only the registered author is an owner here: the app publishes for members
 * only, so it never holds a game's manage token. A game that is missing,
 * already withdrawn or someone else's — and an id that is not a UUID — is
 * `notFound` alike, so the app cannot learn whether another member's game
 * exists.
 */
import type { NextResponse } from 'next/server';

import 'server-only';

import { authorizeGameMutation } from '@/lib/db/games-auth';
import { softDeleteSharedGame, updateSharedGameFields } from '@/lib/db/games-write';
import { MAX_DESCRIPTION_LENGTH, isValidGameTitle } from '@/lib/games/publish-constants';
import { findObjectionableGameText } from '@/lib/games/publish-game-for-author';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';
import { UUID_RE } from '@/lib/validations/uuid';

import { mobileError, mobileJson } from './response';

export type SharedGameWriteResult = { success: true } | { error: string };

/**
 * Replace the title and description of the member's game `id`. The game
 * itself (moves, engine, result) is never touched.
 *
 * Errors, in order: `notFound` for a non-UUID id; `invalid_title` /
 * `invalid_description` for the web's field rules (trimmed title of valid
 * length; description a string within `MAX_DESCRIPTION_LENGTH`, or
 * null/empty to clear it); `moderation.inappropriateContent` for a blocked
 * word, the rule the publish applies to the same two fields, so editing is
 * no way around it; the terms error, since the text is read by other
 * members; and `notFound` when the member does not own a live game `id`.
 */
export async function updateSharedGameForOwner(
  userId: string,
  id: string,
  input: { title?: unknown; description?: unknown }
): Promise<SharedGameWriteResult> {
  if (!UUID_RE.test(id)) return { error: 'notFound' };

  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (!isValidGameTitle(title)) return { error: 'invalid_title' };

  let description: string | null = null;
  if (input.description != null) {
    if (typeof input.description !== 'string') return { error: 'invalid_description' };
    const trimmed = input.description.trim();
    if (trimmed.length > MAX_DESCRIPTION_LENGTH) return { error: 'invalid_description' };
    description = trimmed.length > 0 ? trimmed : null;
  }

  const objectionable = findObjectionableGameText({ title, description });
  if (objectionable) return { error: objectionable };

  const termsError = await requireCurrentTermsAcceptance(userId);
  if (termsError) return termsError;

  if ((await authorizeGameMutation({ gameId: id, userId, token: null })) !== 'ok') {
    return { error: 'notFound' };
  }

  await updateSharedGameFields(id, { title, description });
  return { success: true };
}

/**
 * Withdraw the member's game `id`: a soft delete, after which it drops out of
 * every public read. Not gated on the terms, like every deletion: it removes
 * text rather than publishing any. `notFound` when the member does not own a
 * live game `id`.
 */
export async function deleteSharedGameForOwner(
  userId: string,
  id: string
): Promise<SharedGameWriteResult> {
  if (!UUID_RE.test(id)) return { error: 'notFound' };
  if ((await authorizeGameMutation({ gameId: id, userId, token: null })) !== 'ok') {
    return { error: 'notFound' };
  }
  await softDeleteSharedGame(id);
  return { success: true };
}

/**
 * An owner write's outcome as the app reads it: 200 `{ success: true }`,
 * 404 `notFound`, 403 for the terms error, and 422 with the error string as
 * is for the field and block-list errors, which the app shows rather than
 * retries.
 */
export function sharedGameWriteResponse(result: SharedGameWriteResult): NextResponse {
  if ('success' in result) return mobileJson({ success: true });
  const status =
    result.error === 'notFound'
      ? 404
      : result.error === TERMS_ACCEPTANCE_REQUIRED_ERROR
        ? 403
        : 422;
  return mobileError(result.error, status);
}
