'use server';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard, authenticateGuardAndRequireProfile } from '@/lib/auth';
import { blockTargetExists, blockUser, unblockUser } from '@/lib/moderation/block-write';
import { RATE_LIMITS } from '@/lib/security/rate-limit';
import { isValidUUID } from '@/lib/validations/uuid';

/**
 * The codes a leaderboard block or unblock fails with: the auth guard's
 * (`signInRequired`, `banned`, `rateLimited`, and `profileRequired` for a
 * block), `invalidInput` for an id that is not a UUID, `cannotBlockSelf`,
 * and `userNotFound` for a member who no longer exists.
 */
export type BlockPlayerError =
  | 'signInRequired'
  | 'banned'
  | 'rateLimited'
  | 'profileRequired'
  | 'invalidInput'
  | 'cannotBlockSelf'
  | 'userNotFound';

/**
 * Blocks the member on a leaderboard row, from the row's "⋯" dialog: the web
 * counterpart of the app's `POST /api/mobile/v1/blocks`, with the same checks
 * and the same core (`blockUser`), so the follows between the two are cut,
 * the operator is told of a new block, and the change is logged as from the
 * app or the profile page's block button.
 *
 * Idempotent, like the app's call and unlike the profile page's toggle: the
 * dialog runs the block at once and offers Undo, which is
 * {@link unblockPlayer}, and a toggle sent twice would undo itself. The
 * member is named by id, which the leaderboard sends only on a row whose name
 * it shows.
 */
export async function blockPlayer(
  userId: string
): Promise<ActionResult<Record<never, never>, BlockPlayerError>> {
  const guard = await authenticateGuardAndRequireProfile(RATE_LIMITS.toggleBlock);
  if ('error' in guard) return { error: guard.error as BlockPlayerError };

  if (typeof userId !== 'string' || !isValidUUID(userId)) return { error: 'invalidInput' };
  // Postgres reads a UUID in any case; lower-casing it keeps the self check
  // from missing an upper-case spelling of the own id.
  const targetId = userId.toLowerCase();
  if (targetId === guard.user.id) return { error: 'cannotBlockSelf' };
  if (!(await blockTargetExists(targetId))) return { error: 'userNotFound' };

  await blockUser(guard.user.id, targetId);
  return { success: true };
}

/**
 * Lifts a block made from a leaderboard row: the dialog's Undo, the web
 * counterpart of the app's `DELETE /api/mobile/v1/blocks/<userId>`. Lifting a
 * block that does not exist succeeds and changes nothing, so an Undo sent
 * twice still ends unblocked. As in the app, it needs no profile.
 */
export async function unblockPlayer(
  userId: string
): Promise<ActionResult<Record<never, never>, BlockPlayerError>> {
  const guard = await authenticateAndGuard(RATE_LIMITS.toggleBlock);
  if ('error' in guard) return { error: guard.error };

  if (typeof userId !== 'string' || !isValidUUID(userId)) return { error: 'invalidInput' };

  await unblockUser(guard.user.id, userId.toLowerCase());
  return { success: true };
}
