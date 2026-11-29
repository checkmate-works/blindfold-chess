import { revalidateTag } from 'next/cache';

import {
  EXP_LEADERBOARD_CACHE_TAG,
  LEADERBOARD_CACHE_TAG,
  profileCacheTag,
} from '@/lib/cache-tags';

/**
 * Expire the cached public-profile row of `username` immediately.
 *
 * Every writer of `profiles` calls this for the row it touched — the list of
 * writers and the reason the tag is keyed by username are on
 * {@link profileCacheTag}. It lives here rather than in `@/lib/cache-tags`
 * because that module must import nothing, and this one needs `next/cache`.
 */
export function expireProfileCache(username: string): void {
  revalidateTag(profileCacheTag(username), { expire: 0 });
}

/**
 * Expire both leaderboard caches immediately: the module rankings
 * ({@link LEADERBOARD_CACHE_TAG}) and the EXP ranking
 * ({@link EXP_LEADERBOARD_CACHE_TAG}). Everything that changes who appears
 * on them or with what score calls this — recording a challenge, removing a
 * recorded result, a player hiding from or returning to the leaderboards —
 * so the change shows on the next read rather than after the cache's
 * lifetime.
 */
export function expireLeaderboards(): void {
  revalidateTag(LEADERBOARD_CACHE_TAG, { expire: 0 });
  revalidateTag(EXP_LEADERBOARD_CACHE_TAG, { expire: 0 });
}
