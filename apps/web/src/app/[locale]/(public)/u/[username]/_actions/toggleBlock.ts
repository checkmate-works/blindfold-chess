'use server';

import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';

import { authenticateGuardAndRequireProfile } from '@/lib/auth';
import { blockUser, unblockUser } from '@/lib/moderation/block-write';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import { getBlockTargetByUsername } from '../_lib/queries';

type ToggleBlockResult = { blocked: boolean } | { error: string };

export async function toggleBlock(
  targetUsername: string,
  locale: string
): Promise<ToggleBlockResult> {
  assertSupportedLocale(locale);

  const guardResult = await authenticateGuardAndRequireProfile(RATE_LIMITS.toggleBlock);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  const target = await getBlockTargetByUsername(targetUsername);
  const targetProfileId = target?.id;

  if (!targetProfileId) {
    return { error: 'userNotFound' };
  }

  if (targetProfileId === user.id) {
    return { error: 'cannotBlockSelf' };
  }

  // The web flips the state with one button; the two writes behind it are
  // the app's block API's (`blockUser` / `unblockUser`), so both surfaces cut
  // the follows in both directions, tell the operator of a new block and log
  // every change in the same way. `blockUser` reports whether the block is
  // new: when it already stood, this press means "unblock".
  const { changed: blocked } = await blockUser(user.id, targetProfileId);
  if (!blocked) await unblockUser(user.id, targetProfileId);

  // No revalidatePath: all three routes are dynamic, and `BlockActions` calls
  // `router.refresh()` on success for the page the user is actually on.

  return { blocked };
}
