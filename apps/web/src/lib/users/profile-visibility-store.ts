import { eq } from 'drizzle-orm';
import 'server-only';

import { expireLeaderboards, expireProfileCache } from '@/lib/cache-expire';
import { db, profiles } from '@/lib/db';

import { type ProfileVisibility, isProfileVisibility } from './profile-visibility';

/**
 * `userId`'s profile visibility. A user without a profile row yet reads as
 * `public`, the column's default.
 */
export async function readProfileVisibility(userId: string): Promise<ProfileVisibility> {
  const [row] = await db
    .select({ profileVisibility: profiles.profileVisibility })
    .from(profiles)
    .where(eq(profiles.id, userId))
    .limit(1);
  const value = row?.profileVisibility;
  return isProfileVisibility(value) ? value : 'public';
}

/**
 * Sets `userId`'s profile visibility and expires the caches keyed to it.
 *
 * Expired here: the cached `/u/[username]` row, so the profile page turns
 * 404 (or back) on the next request, and both leaderboards, whose rows carry
 * the name. Not expired: the content pages that show the member as an
 * author. Those caches are not keyed by author — a display-name edit already
 * reaches them only when they next regenerate — so the byline follows within
 * their lifetime rather than at once, and the setting's help text says so.
 *
 * Returns false when the user has no profile row (no username yet), so
 * nothing was written.
 */
export async function writeProfileVisibility(
  userId: string,
  visibility: ProfileVisibility
): Promise<boolean> {
  const [updated] = await db
    .update(profiles)
    .set({ profileVisibility: visibility })
    .where(eq(profiles.id, userId))
    .returning({ username: profiles.username });

  if (updated) {
    expireProfileCache(updated.username);
  }
  expireLeaderboards();
  return updated !== undefined;
}
