'use server';

import { isSupporterBadgeShape } from '@blindfold-chess/icons/data';
import { isSupporterBadgeColor } from '@blindfold-chess/ui';
import { and, eq, isNotNull } from 'drizzle-orm';

import type { ActionResult } from '@/lib/action-types';
import { authenticateAndGuard } from '@/lib/auth';
import { expireLeaderboards, expireProfileCache } from '@/lib/cache-expire';
import { db, profiles } from '@/lib/db';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

export type UpdateSupporterBadgeInput = { shape: string; color: string } | null;

/**
 * Set the caller's supporter badge (サポーターバッジ) to a shape and a
 * colour, or take it off with `null`.
 *
 * Only a member who has supported the site (`profiles.supporter_since` is
 * set) may set one; the condition is part of the UPDATE, so a request from
 * anyone else changes nothing and reports `not_supporter`; a shape or
 * colour that is not offered reports `invalid_badge`. Taking the badge
 * off is allowed to anyone, as it only clears the two columns. Shares the
 * profile edit's rate limit, being an edit of how the profile looks.
 */
export async function updateSupporterBadge(
  input: UpdateSupporterBadgeInput
): Promise<ActionResult> {
  const guardResult = await authenticateAndGuard(RATE_LIMITS.updateProfile);
  if ('error' in guardResult) {
    return { error: guardResult.error };
  }
  const { user } = guardResult;

  if (
    input !== null &&
    !(isSupporterBadgeShape(input.shape) && isSupporterBadgeColor(input.color))
  ) {
    return { error: 'invalid_badge' };
  }

  const [updated] = await db
    .update(profiles)
    .set({
      supporterBadgeShape: input?.shape ?? null,
      supporterBadgeColor: input?.color ?? null,
      updatedAt: new Date(),
    })
    .where(
      input === null
        ? eq(profiles.id, user.id)
        : and(eq(profiles.id, user.id), isNotNull(profiles.supporterSince))
    )
    .returning({ username: profiles.username });

  if (!updated) {
    return { error: 'not_supporter' };
  }
  // The public profile row is cached per username, and the leaderboards cache
  // the badge beside the score.
  expireProfileCache(updated.username);
  expireLeaderboards();
  return { success: true };
}
