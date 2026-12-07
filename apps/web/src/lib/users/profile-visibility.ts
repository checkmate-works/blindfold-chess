/**
 * Profile visibility (プロフィールの公開範囲) — whether other people may see
 * who a member is.
 *
 * The values are 公開 (`public`) and 非公開 (`private`), and the anonymous
 * author is 匿名ユーザー.
 *
 * - `public`: the default. The profile page is reachable and the member's name
 *   is shown on everything they have posted.
 * - `private`: nobody but the member sees the profile page (`/u/[username]`
 *   and its sub-pages answer 404 to everyone else), and everywhere their
 *   identity would otherwise appear — the author of a topic post, game,
 *   problem, kata or chunk, a comment, a notification's actor, a leaderboard
 *   row — it is replaced by the anonymous author. The content itself stays
 *   where it is: other people's threads, puzzles they solve and katas that
 *   link a chunk keep working.
 *
 * @design One anonymous author, whatever the reason
 * The queries that attach an author to content already had to cope with a
 * deleted account, by LEFT JOINing the profile on a condition that excludes it
 * and rendering a `null` author as an unlinked placeholder. A private profile
 * is excluded by that same join condition (`presentableProfileJoinOn` in
 * `@/lib/db/profile-select`), so it is drawn by the same code with the same
 * label (`common.anonymousUser`). That is why the label no longer says the
 * person left: a reader cannot tell a deleted author from a private one, which
 * also means the placeholder itself discloses nothing.
 *
 * @design The same view for everyone, the member included
 * The exclusion does not depend on who is looking, so a private member sees
 * their own posts with the anonymous byline too — which is also what everyone
 * else sees, so the page shows them the effect of the setting. It keeps every
 * author-bearing read viewer-independent, which is what lets the content
 * pages stay statically rendered and cached. Their own profile page is the
 * exception: it is the one place a private member looks at themselves.
 *
 * @design What private leaves untouched
 * - The member's own activity on the home feed is removed outright rather than
 *   anonymised (`excludeUnpresentableActors`): a feed card's subject is who
 *   did something.
 * - Leaderboards keep the row and its rank and only lose the name; leaving the
 *   boards is the separate `hidden_from_leaderboard` opt-out.
 * - Follow rows are kept, so going public again restores them, but a private
 *   member is left out of every follower and following list, their followers
 *   stop being notified of new content, and nobody can start following them.
 *
 * @design Why a varchar and not a boolean
 * A follower-only level (X's protected accounts, with follow requests) is a
 * plausible next value and was deliberately not built yet. It would be the
 * first value whose answer depends on the viewer, so adding it means giving
 * the author joins a viewer — a change to `presentableProfileJoinOn` and its
 * callers, not to this column.
 *
 * Imports nothing, so client components may import the type and the list.
 */
export const PROFILE_VISIBILITIES = ['public', 'private'] as const;

export type ProfileVisibility = (typeof PROFILE_VISIBILITIES)[number];

export function isProfileVisibility(value: unknown): value is ProfileVisibility {
  return (PROFILE_VISIBILITIES as readonly unknown[]).includes(value);
}
