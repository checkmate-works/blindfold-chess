import { revalidateTag } from 'next/cache';

import {
  DAILY_PUZZLE_CACHE_TAG,
  EXP_LEADERBOARD_CACHE_TAG,
  LEADERBOARD_CACHE_TAG,
  TOPIC_POST_COUNTS_CACHE_TAG,
  glossaryPositionsTag,
  profileCacheTag,
  subscriptionStatusTag,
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
 * on them, how they are shown or with what score calls this — recording a
 * challenge, removing a recorded result, a player hiding from or returning to
 * the leaderboards, editing (onboarding, the avatar and the supporter badge
 * included) or hiding their profile or deleting their account, an admin
 * resetting a profile, an account being suspended or reinstated —
 * so the change shows on the next read rather than after the cache's
 * lifetime.
 */
export function expireLeaderboards(): void {
  revalidateTag(LEADERBOARD_CACHE_TAG, { expire: 0 });
  revalidateTag(EXP_LEADERBOARD_CACHE_TAG, { expire: 0 });
}

/**
 * Expire the cached top-level post COUNTs ({@link TOPIC_POST_COUNTS_CACHE_TAG})
 * immediately. The topic index pages paginate against those counts, so every
 * write that adds or removes a post calls this: a count that lags the list
 * beside it shows as a missing or an empty last page.
 */
export function expireTopicPostCounts(): void {
  revalidateTag(TOPIC_POST_COUNTS_CACHE_TAG, { expire: 0 });
}

/**
 * Expire the day's puzzle pick ({@link DAILY_PUZZLE_CACHE_TAG}) immediately.
 * Called when the featured pool it is drawn from changes, or a puzzle in it
 * may have — a puzzle featured, unfeatured, edited or deleted, by an admin or
 * by its author — so the Daily Puzzle card follows at once rather than at its
 * hourly revalidate.
 */
export function expireDailyPuzzle(): void {
  revalidateTag(DAILY_PUZZLE_CACHE_TAG, { expire: 0 });
}

/**
 * Expire the problem list and example positions of the given glossary terms
 * ({@link glossaryPositionsTag}) immediately, which re-renders only those
 * terms' pages. Called by every write that changes a problem those pages list
 * (created, edited, retagged or deleted; `listTermSlugsOfPosition` names the
 * terms) and by the admin annotation editor. The entries otherwise live for a
 * week, linking to a deleted problem all that time.
 */
export function expireGlossaryTermPositions(slugs: readonly string[]): void {
  for (const slug of slugs) {
    revalidateTag(glossaryPositionsTag(slug), { expire: 0 });
  }
}

/**
 * How long a stale subscription-status answer may still be served after its writer
 * ran, in seconds. It matches the 60-second lifetime `cachedExistenceCheck`
 * gives the subscription read, so an explicit expiry never outlives the cache's own.
 */
const ENTITLEMENT_EXPIRE_SECONDS = 60;

/**
 * Expire the cached "does this user have an active subscription" answer of
 * `userId`. Every writer of the Stripe `subscriptions` mirror calls this for
 * the user whose row it changed — see {@link subscriptionStatusTag}.
 */
export function expireSubscriptionStatus(userId: string): void {
  revalidateTag(subscriptionStatusTag(userId), { expire: ENTITLEMENT_EXPIRE_SECONDS });
}
