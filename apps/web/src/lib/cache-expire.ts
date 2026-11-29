import { revalidateTag } from 'next/cache';

import { profileCacheTag } from '@/lib/cache-tags';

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
