import { type SQL, and, eq, isNull, sql } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';

import { profiles } from './schema';

/**
 * Canonical author-profile columns selected alongside user-generated content.
 * Spread additional columns on top for callers that need more
 * (e.g. `{ ...AUTHOR_PROFILE_COLUMNS, country: profiles.country }`).
 *
 * The row shape these produce is `AuthorProfile` in `@/lib/users/author-profile`
 * — declare results with that type rather than re-listing the three fields.
 */
export const AUTHOR_PROFILE_COLUMNS = {
  username: profiles.username,
  displayName: profiles.displayName,
  avatarUrl: profiles.avatarUrl,
};

/**
 * {@link AUTHOR_PROFILE_COLUMNS} plus the two chips rendered beside the name.
 * Selected by the surfaces that show an author socially — the topic and feed
 * cards, the rank-update actor.
 *
 * The row shape this produces is `SocialAuthorProfile` in
 * `@/lib/users/author-profile`; declare results with that type rather than
 * re-listing the five fields, which is how `country` and `flair` came to be
 * spelled out in five places after being added for one of them.
 */
export const SOCIAL_AUTHOR_COLUMNS = {
  ...AUTHOR_PROFILE_COLUMNS,
  flair: profiles.flair,
  country: profiles.country,
  supporterBadgeShape: profiles.supporterBadgeShape,
  supporterBadgeColor: profiles.supporterBadgeColor,
} as const;

/**
 * The account is in use: neither soft-deleted nor banned. These are the
 * members whose profile page exists, who can be followed or blocked by name
 * and who are sent an announcement.
 *
 * It says nothing about the member's own visibility setting; a query that
 * shows people to others also needs {@link isPresentableProfile}.
 */
export function isLiveProfile(): SQL {
  return and(isNull(profiles.deletedAt), isNull(profiles.bannedAt)) as SQL;
}

/**
 * The profile is one whose identity may be shown to others: not soft-deleted
 * and set to `public` (`ProfileVisibility` in `@/lib/users/profile-visibility`
 * says what the other values hide and why the test ignores the viewer).
 *
 * For a query that already has `profiles` joined and must drop the rows it
 * cannot name (a list of people). Content that should survive with an
 * anonymous author uses {@link presentableProfileJoinOn} instead.
 */
export function isPresentableProfile(): SQL {
  return and(isNull(profiles.deletedAt), eq(profiles.profileVisibility, 'public')) as SQL;
}

/**
 * Join condition for attaching the author's profile to a content row, leaving
 * it `null` when the author may not be shown — a deleted account or a private
 * one ({@link isPresentableProfile}). Use with a LEFT JOIN so the content still
 * surfaces, drawn with the anonymous author:
 *
 * `.leftJoin(profiles, presentableProfileJoinOn(chunks.userId))`
 *
 * Formerly `presentableProfileJoinOn`, which excluded deleted accounts only.
 */
export function presentableProfileJoinOn(ownerColumn: AnyPgColumn): SQL {
  return and(eq(ownerColumn, profiles.id), isPresentableProfile()) as SQL;
}

/**
 * Selects `column` only when the joined profile may be shown
 * ({@link isPresentableProfile}), `NULL` otherwise.
 *
 * For rows that must keep their place even when their person may not be named
 * — a leaderboard keeps a private player's rank and score — and so join
 * `profiles` unconditionally instead of through
 * {@link presentableProfileJoinOn}. The caller draws a null `username` as the
 * anonymous player, unlinked.
 */
export function presentableOrNull<T>(column: AnyPgColumn): SQL<T | null> {
  return sql<T | null>`case when ${isPresentableProfile()} then ${column} end`;
}

/**
 * {@link SOCIAL_AUTHOR_COLUMNS}, each through {@link presentableOrNull}. A
 * function rather than a constant so importing this module builds no SQL.
 */
export const maskedSocialAuthorColumns = () => ({
  username: presentableOrNull<string>(profiles.username),
  displayName: presentableOrNull<string>(profiles.displayName),
  avatarUrl: presentableOrNull<string>(profiles.avatarUrl),
  flair: presentableOrNull<string>(profiles.flair),
  country: presentableOrNull<string>(profiles.country),
  supporterBadgeShape: presentableOrNull<string>(profiles.supporterBadgeShape),
  supporterBadgeColor: presentableOrNull<string>(profiles.supporterBadgeColor),
});

/** The raw-SQL spelling of {@link isPresentableProfile} against `profiles p`. */
export const presentableProfilePSql = (): SQL =>
  sql.raw("(p.deleted_at IS NULL AND p.profile_visibility = 'public')");

/**
 * The profile's avatar URL when the content check passed that exact URL and
 * the profile may be shown ({@link isPresentableProfile}); `NULL` otherwise.
 *
 * "Passed" means `avatar_check_verdict = 'passed' AND avatar_check_url =
 * avatar_url`. The verdict is stored together with the URL it judged, so a
 * new upload, a cleared avatar, Reset profile or account deletion — anything
 * that rewrites `avatar_url` — turns the avatar back into unchecked without
 * touching the check columns. Comparing the two URLs here is what makes that
 * hold; testing the verdict alone would let a replaced image inherit the
 * previous image's pass.
 *
 * Selected only where an avatar leaves for a surface that may show nothing
 * unchecked (the app's leaderboard); the web keeps using the plain
 * `avatarUrl` of {@link maskedSocialAuthorColumns}.
 */
export function checkedAvatarUrlOrNull(): SQL<string | null> {
  return sql<
    string | null
  >`case when ${isPresentableProfile()} and ${profiles.avatarCheckVerdict} = 'passed' and ${profiles.avatarCheckUrl} = ${profiles.avatarUrl} then ${profiles.avatarUrl} end`;
}

/** The raw-SQL spelling of {@link checkedAvatarUrlOrNull} against `profiles p`. */
export const checkedAvatarUrlPSql = (): SQL =>
  sql`CASE WHEN ${presentableProfilePSql()} AND p.avatar_check_verdict = 'passed' AND p.avatar_check_url = p.avatar_url THEN p.avatar_url END`;
