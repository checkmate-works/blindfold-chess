import { revalidateTag } from 'next/cache';

import { eq } from 'drizzle-orm';
import 'server-only';

import { expireProfileCache } from '@/lib/cache-expire';
import { EXP_LEADERBOARD_CACHE_TAG, LEADERBOARD_CACHE_TAG } from '@/lib/cache-tags';
import { db, profiles } from '@/lib/db';

/**
 * Whether `userId` has opted out of public leaderboards
 * (`profiles.hidden_from_leaderboard`). A user without a profile row yet
 * reads as visible, the column's default.
 */
export async function readLeaderboardHidden(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ hiddenFromLeaderboard: profiles.hiddenFromLeaderboard })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);
  return row?.hiddenFromLeaderboard ?? false;
}

/**
 * Sets the leaderboard opt-out for `userId` and purges the caches that show
 * it. Shared by the web's privacy settings and the app's
 * `POST /api/mobile/v1/leaderboard-visibility`.
 *
 * Returns false when the user has no profile row (no username yet), so
 * nothing was written: such a user is absent from every leaderboard anyway,
 * since a ranking row needs a username to be drawn.
 */
export async function writeLeaderboardHidden(userId: string, hidden: boolean): Promise<boolean> {
  const [updated] = await db
    .update(profiles)
    .set({ hiddenFromLeaderboard: hidden })
    .where(eq(profiles.id, userId))
    .returning({ username: profiles.username });

  // `hidden_from_leaderboard` is not in the cached public-profile projection,
  // but every writer of `profiles` expires that row's tag — see
  // `profileCacheTag` for why there are no per-column exceptions.
  if (updated) {
    expireProfileCache(updated.username);
  }

  // Both ranking caches are tagged (60s TTL); purge them so opting out takes
  // effect on the next leaderboard view instead of up to a minute later.
  // Same expire profile as `finishChallengeAttempt`, which purges these tags
  // on every recorded challenge.
  revalidateTag(LEADERBOARD_CACHE_TAG, { expire: 0 });
  revalidateTag(EXP_LEADERBOARD_CACHE_TAG, { expire: 0 });
  return updated !== undefined;
}
