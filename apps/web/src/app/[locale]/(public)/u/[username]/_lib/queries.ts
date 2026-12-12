import { cache } from 'react';

import { unstable_cache } from 'next/cache';

import { and, eq, isNull } from 'drizzle-orm';

import { getOptionalUser } from '@/lib/auth';
import { profileCacheTag } from '@/lib/cache-tags';
import { AUTHOR_PROFILE_COLUMNS, db, isPresentableProfile, profiles } from '@/lib/db';

/**
 * The public profile row, behind the Data Cache under a per-username tag.
 *
 * @design Why this read is cached
 * `/u/[username]` and its archive sub-pages are dynamic, and every render
 * starts with this lookup — the two `problems` archives are the pages a
 * crawler hits hardest, and each of their renders fires this SELECT plus the
 * shell's aggregates in parallel. The session pooler's connection budget is shared
 * across every warm instance, so that fan-out is what put a sweep (and, once,
 * a single human on two profiles) at the pool ceiling with
 * `EMAXCONNSESSION` (Sentry BLINDFOLD-CHESS-WEB-5H, 2026-08-18 / -08-22).
 *
 * A profile row changes only when its owner edits it, so an hour of staleness
 * is not the freshness bound that matters: every writer of `profiles` expires
 * {@link profileCacheTag} for the row it touched, which is what makes an edit
 * visible on the next render. The list of those writers is in that tag's
 * TSDoc — adding a new one without the `revalidateTag` is the way this goes
 * wrong.
 *
 * A miss is cached too, deliberately: a crawler walking made-up usernames
 * would otherwise cost one connection per 404. `setUsername` expires the tag
 * on the INSERT, so a name that gets registered after such a probe still
 * resolves immediately.
 *
 * The projection is all text columns — nothing here survives the Data Cache's
 * JSON round-trip as a different type. Keep it that way: adding a `Date`
 * column would silently hand callers a string.
 *
 * @design Why a banned member's profile is not found
 * A deleted or banned member has no public profile: this read, and so
 * `/u/[username]` and every page under it, answers 404 for both. A ban used
 * to only set `banned_at`, which left an offending bio, avatar or display
 * name on show — so reporting a profile would have been a promise the
 * moderators could not keep. Usernames passed the name filter at sign-up and
 * cannot be changed (they are also URLs and cache keys), so a bad username is
 * dealt with by a ban, which takes the profile down with it. `banUser` and
 * `unbanUser` expire {@link profileCacheTag}, so the change shows on the next
 * render rather than after the hour's revalidation.
 *
 * What a ban leaves exposed: the member's past posts still show their name
 * and avatar (an admin profile reset blanks the avatar; posts are removed one
 * by one), and the `profiles` row stays readable column-by-column through
 * the anonymous API key (blank once reset).
 */
const loadProfileByUsername = (username: string) =>
  unstable_cache(
    async () => {
      const [profile] = await db
        .select({
          ...AUTHOR_PROFILE_COLUMNS,
          id: profiles.id,
          bio: profiles.bio,
          country: profiles.country,
          flair: profiles.flair,
          supporterBadgeShape: profiles.supporterBadgeShape,
          supporterBadgeColor: profiles.supporterBadgeColor,
          fideId: profiles.fideId,
          chesscomUsername: profiles.chesscomUsername,
          lichessUsername: profiles.lichessUsername,
          xUsername: profiles.xUsername,
          instagramUsername: profiles.instagramUsername,
          youtubeHandle: profiles.youtubeHandle,
          profileVisibility: profiles.profileVisibility,
        })
        .from(profiles)
        .where(
          and(
            eq(profiles.username, username),
            isNull(profiles.deletedAt),
            isNull(profiles.bannedAt)
          )
        )
        .limit(1);

      return profile ?? null;
    },
    ['profile-by-username', username],
    { tags: [profileCacheTag(username)], revalidate: 3600 }
  )();

/**
 * The profile at `username` as the current viewer may see it: `null` when
 * there is no such live member, and also when the member is private and the
 * viewer is anyone but themselves — so every page under `/u/[username]`, and
 * its metadata, answers a private profile exactly as it answers a username
 * nobody has (`ProfileVisibility` in `@/lib/users/profile-visibility`).
 *
 * The viewer is read only for a private row, so a public profile costs no
 * auth lookup it did not already make.
 *
 * Wrapped with `React.cache` so the metadata generator and the page
 * component can both call `getProfileByUsername(username)` without
 * re-entering the Data Cache twice per request.
 */
export const getProfileByUsername = cache(async (username: string) => {
  const profile = await loadProfileByUsername(username);
  if (!profile || profile.profileVisibility === 'public') return profile;

  const viewer = await getOptionalUser();
  return viewer?.id === profile.id ? profile : null;
});

/**
 * The id of the live profile registered under `username`, or null when no
 * such member exists, the account has been deleted, or the member is banned
 * (the same members whose profile page is a 404, see
 * {@link getProfileByUsername}).
 *
 * Uncached on purpose: this is the target lookup of a mutation (follow,
 * block), which must act on the row as it is now, not as the profile page
 * last rendered it. The follow and block actions each wrote this SELECT
 * out; both need the same answer and both then compare it to the caller.
 */
export async function findLiveProfileIdByUsername(username: string): Promise<string | null> {
  const [target] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(
      and(eq(profiles.username, username), isNull(profiles.deletedAt), isNull(profiles.bannedAt))
    )
    .limit(1);
  return target?.id ?? null;
}

/** Minimal identity for blocking, including suspended accounts. */
export async function getBlockTargetByUsername(username: string) {
  const [target] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.username, username), isNull(profiles.deletedAt)))
    .limit(1);
  return target ?? null;
}

/**
 * {@link findLiveProfileIdByUsername}, narrowed to a member who may be shown
 * — the target a new follow may name. A private member cannot be followed:
 * their username is not supposed to reach anyone, so the action answers as if
 * it named nobody.
 */
export async function findPresentableProfileIdByUsername(username: string): Promise<string | null> {
  const [target] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.username, username), isPresentableProfile()))
    .limit(1);
  return target?.id ?? null;
}
