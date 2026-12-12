/**
 * The public identity of whoever authored a piece of content: the three
 * fields every avatar-and-name rendering needs, and nothing else.
 *
 * @description
 * This is the type counterpart of `AUTHOR_PROFILE_COLUMNS` in
 * `@/lib/db/profile-select` — that constant is what queries select, this is
 * what they return. Before they were paired, the same three fields had been
 * written out by hand in sixteen places under nine different names
 * (`SharedGameAuthor`, `RepertoireAuthorProfile`, `EditRequestProposer`,
 * `ProposerProfile`, `EditorProfile`, …), which is how a `country` or `flair`
 * added for one surface quietly fails to reach the others.
 *
 * Kept in `@/lib/users` rather than beside the columns on purpose: client
 * components render these (comment headers, edit-request rows, list cards),
 * and this module imports nothing, so no `import type` here can ever drag
 * Drizzle or the schema toward a client bundle.
 *
 * Richer view models that genuinely need more — the EXP leaderboard adds
 * `totalExp` — are NOT this type. They have their own reason to change;
 * intersect (see {@link SocialAuthorProfile}) or declare separately rather
 * than widening this one.
 */
export type AuthorProfile = {
  username: string;
  displayName: string | null;
  avatarUrl: string | null;
};

/**
 * `AuthorProfile` plus the profile id, for callers that key by user (optimistic
 * list updates, "is this me?" comparisons) rather than only rendering.
 */
export type IdentifiedAuthorProfile = AuthorProfile & { id: string };

/**
 * {@link AuthorProfile} plus the chips rendered beside the name: the
 * country flag, the flair emoji and the supporter badge.
 *
 * This is the type counterpart of `SOCIAL_AUTHOR_COLUMNS` in
 * `@/lib/db/profile-select`, the same way `AuthorProfile` pairs with
 * `AUTHOR_PROFILE_COLUMNS`. The columns constant existed under a different
 * name and the type did not, so four surfaces — the home feed's actor, the
 * rank-update loader, and both topic card prop types — each wrote the five
 * fields out by hand. Two had drifted to `username: string | null`, which the
 * schema does not allow and account deletion deliberately preserves (see
 * `deleteAccount`): a deleted author is represented by the whole profile being
 * `null`, never by a nameless one.
 *
 * `challenge-queries`' leaderboard row is NOT this type even though it happens
 * to carry the same five fields. It changes for scoring reasons — a new
 * tiebreak column, a different period — and these change for identity ones.
 */
export type SocialAuthorProfile = AuthorProfile & {
  country: string | null;
  flair: string | null;
  /**
   * The supporter badge (サポーターバッジ) as stored: a shape name and a
   * colour name, both `null` when the author wears none. Rendered by
   * `SupporterBadge`, which draws nothing for a pair it does not know.
   */
  supporterBadgeShape: string | null;
  supporterBadgeColor: string | null;
};

/**
 * The public profile page for an author, or `null` when there is nobody to
 * link to — a deleted account, or a provisional user who never set a username.
 *
 * Seventeen call sites wrote the ternary out. That is not just repetition:
 * the "no username means no link" rule is the one thing standing between a
 * deleted author and a `/u/undefined` link, and it belongs next to the type
 * whose `username` it reads.
 */
export function buildProfileHref(
  profile: { username?: string | null } | null | undefined
): string | null {
  return profile?.username ? `/u/${profile.username}` : null;
}

/**
 * Narrow a joined profile row to exactly the {@link SocialAuthorProfile}
 * fields, or `null` when the content has no live author.
 *
 * A `LEFT JOIN profiles` selected through `SOCIAL_AUTHOR_COLUMNS` already
 * produces this shape, so the pick is not a conversion — it is a boundary.
 * The three home-feed loaders serialise their result straight into the page
 * payload, and re-listing the fields is what keeps a column added to
 * `SOCIAL_AUTHOR_COLUMNS` for one surface from silently shipping to every
 * feed card. Each loader wrote the same ternary out, and one of them guarded
 * on `author.username` rather than on `author`; per the note on
 * {@link SocialAuthorProfile} those are the same test, because a missing
 * author is the whole object being `null` and never a nameless one.
 */
export function toSocialAuthorProfile(
  author: SocialAuthorProfile | null | undefined
): SocialAuthorProfile | null {
  if (!author) return null;
  return {
    username: author.username,
    displayName: author.displayName,
    avatarUrl: author.avatarUrl,
    country: author.country,
    flair: author.flair,
    supporterBadgeShape: author.supporterBadgeShape,
    supporterBadgeColor: author.supporterBadgeColor,
  };
}
