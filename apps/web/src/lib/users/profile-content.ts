/**
 * What a member writes on their own profile (プロフィールの入力欄): the
 * `profiles` columns behind the profile form, except the country, which is
 * picked from a list and says nothing a moderator would have to take down.
 * The username is not here either: it is chosen once, at registration, and
 * outlives both a reset and the account.
 *
 * The one list three places work from. A new field of the form is added
 * here, and is then blanked by an admin's reset of the profile
 * (`resetProfileContentAdmin`) and by account deletion (`deleteAccount`,
 * which blanks the country too), and kept in the snapshot of a reported
 * profile (`loadReportTarget`), which names the one column it leaves out.
 */
import 'server-only';

import { profiles } from '@/lib/db';

/** Every column of the member's own content, blank: what a reset writes. */
export const CLEARED_PROFILE_CONTENT = {
  displayName: null,
  avatarUrl: null,
  bio: null,
  flair: null,
  fideId: null,
  chesscomUsername: null,
  lichessUsername: null,
  xUsername: null,
  instagramUsername: null,
  youtubeHandle: null,
} as const satisfies Partial<Record<keyof typeof profiles.$inferInsert, null>>;

type ProfileContentColumn = keyof typeof CLEARED_PROFILE_CONTENT;

/** The same columns, for a `select`. */
export function profileContentColumns(): Pick<typeof profiles, ProfileContentColumn> {
  const names = Object.keys(CLEARED_PROFILE_CONTENT) as ProfileContentColumn[];
  return Object.fromEntries(names.map((name) => [name, profiles[name]])) as Pick<
    typeof profiles,
    ProfileContentColumn
  >;
}
