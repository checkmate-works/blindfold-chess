'use server';

import { assertSupportedLocale } from '@/i18n/assertSupportedLocale';
import { and, eq } from 'drizzle-orm';

import { authenticateGuardAndRequireProfile } from '@/lib/auth';
import { db, userBlocks } from '@/lib/db';
import { toggleByInsert } from '@/lib/db/toggle-by-insert';
import { logBlockChange, severFollowsBetween } from '@/lib/moderation/block-write';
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

  const blocked = await toggleByInsert(
    () => db.insert(userBlocks).values({ blockerId: user.id, blockedId: targetProfileId }),
    () =>
      db
        .delete(userBlocks)
        .where(and(eq(userBlocks.blockerId, user.id), eq(userBlocks.blockedId, targetProfileId)))
  );

  // The side effects are shared with the app's block API (`blockUser` /
  // `unblockUser`) so the two cannot drift apart: a new block severs the
  // follow graph in BOTH directions, and every change is logged. The toggle
  // itself stays here, insert-first, because the web flips the state with one
  // button.
  if (blocked) await severFollowsBetween(user.id, targetProfileId);
  logBlockChange(user.id, targetProfileId, blocked);

  // No revalidatePath: all three routes are dynamic, and `BlockActions` calls
  // `router.refresh()` on success for the page the user is actually on.

  return { blocked };
}
