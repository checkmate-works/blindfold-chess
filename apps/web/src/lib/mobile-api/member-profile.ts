/**
 * Member Profile for the app (アプリのプロフィール) — another member's
 * profile as the app is sent it (`GET /api/mobile/v1/members/[username]`),
 * the app's counterpart of the identity header of the web's `/u/[username]`.
 *
 * @description
 * The fourth place the app shows another member, after the challenge
 * leaderboards, a featured problem's author and the comments under an
 * announcement; those three open it from the member's name. It follows the
 * same rules: only a registered member who is not suspended may read it
 * (the route), the viewer's blocks either way hide the member, and every
 * field the app is sent passed a check when it was written (the table in
 * `docs/moderation-runbook.md`, "What the mobile app shows of other
 * members").
 *
 * @design Built field by field from an allow-list
 * As a leaderboard row is: the row the query hands back carries more than
 * the app may show (the stored avatar, a bio or flair that has not passed),
 * and {@link toMobileMemberProfile} picks the checked value of each field,
 * so nothing reaches the wire by being spread.
 *
 * @design One "not found" for every reason
 * An unknown username, a deleted, private or suspended account, and a block
 * either way all answer the same 404, so the route cannot tell a viewer that
 * a member blocked them, or that a private member exists.
 *
 * @design What the web profile has and the app does not
 * The timeline, the posts and problems tabs and the achievements stay on the
 * web: they hold content no check covers (titles, descriptions) or screens
 * the app does not have. Following and unfollowing the member is in the app
 * too (`…/members/[username]/follow`), but the lists of whom a member follows
 * and who follows them, and the follower count, stay on the web: a list would
 * be one more place that shows other members, each of which needs its own way
 * to report and block them. Nor does the profile say that the member follows
 * the viewer: that is the member's doing, not the viewer's own state.
 *
 * The published games are in the app too, from a route of their own
 * (`…/members/[username]/games`), but not as the web's tab lists them: only
 * those whose title and description passed the text check, by the rules of the
 * app's list of published games (`listMobileSharedGamesByAuthor`). Linked
 * account names have no check. The supporter badge is checked by construction
 * but the app has no way to draw it yet.
 */
import type { MobileMemberProfileResponse } from '@blindfold-chess/features/mobile-api';
import { eq } from 'drizzle-orm';
import 'server-only';

import { db, profileBioPassedSql, profiles } from '@/lib/db';
import type { RankSlug } from '@/lib/db/data/ranks';
import { checkedAvatarUrlOrNull } from '@/lib/db/profile-select';
import { resolveHighestAchievedSlug } from '@/lib/dojo/rank-progression';
import { getAchievedSlugsForUser } from '@/lib/dojo/rank-queries';
import { getBlockedUserIds } from '@/lib/moderation/block';
import { isFollowing } from '@/lib/social/follows';
import { isAllowedFlair } from '@/lib/users/flair-allow-list';

/** The member's row as the query hands it back, before the viewer is known. */
export type MemberProfileRow = {
  userId: string;
  username: string;
  displayName: string | null;
  /** As stored: shown only to the member themselves. */
  avatarUrl: string | null;
  /** The avatar only when the image check passed the URL the profile holds. */
  checkedAvatarUrl: string | null;
  bio: string | null;
  /** The text check passed the current bio (SQL NULL when there is none). */
  bioPassed: boolean | null;
  flair: string | null;
  country: string | null;
  deleted: boolean;
  /** `profile_visibility` is not `public`. */
  private: boolean;
  banned: boolean;
};

/**
 * What the app may show of the member in `row` to `viewerId`, or
 * `undefined` when it may show nothing (see the module TSDoc for which
 * members those are). The viewer's own profile is sent as stored, `self`
 * true: it is their own content, shown to them checked or not, as on their
 * own leaderboard row.
 */
export function toMobileMemberProfile(
  row: MemberProfileRow,
  viewerId: string,
  blockedIds: readonly string[],
  rankSlug: RankSlug | null,
  flairAllowed: (flair: string) => boolean
): MobileMemberProfileResponse | undefined {
  if (row.deleted) return undefined;
  if (row.userId === viewerId) {
    return {
      member: {
        userId: row.userId,
        username: row.username,
        displayName: row.displayName,
        avatarUrl: row.avatarUrl,
        bio: row.bio,
        flair: row.flair,
        country: row.country,
        rankSlug,
      },
      self: true,
    };
  }
  if (row.private || row.banned || blockedIds.includes(row.userId)) return undefined;
  return {
    member: {
      userId: row.userId,
      username: row.username,
      displayName: row.displayName,
      avatarUrl: row.checkedAvatarUrl,
      bio: row.bioPassed === true ? row.bio : null,
      flair: row.flair !== null && flairAllowed(row.flair) ? row.flair : null,
      country: row.country,
      rankSlug,
    },
    self: false,
  };
}

/**
 * What the app may show `viewerId` of `username`, the rank not read yet
 * (`null`), or `undefined` when there is no member the viewer may be shown
 * under that name. Everything the app serves about a member by their username
 * goes through here, so the profile and the lists under it answer "not
 * found" for the same members.
 *
 * A failed read of the viewer's blocks is thrown, not degraded, as on the
 * leaderboard: an answer that could not apply them would show the viewer a
 * member they blocked.
 */
async function loadShownMember(
  viewerId: string,
  username: string
): Promise<MobileMemberProfileResponse | undefined> {
  const [rows, blockedIds] = await Promise.all([
    db
      .select({
        userId: profiles.id,
        username: profiles.username,
        displayName: profiles.displayName,
        avatarUrl: profiles.avatarUrl,
        checkedAvatarUrl: checkedAvatarUrlOrNull(),
        bio: profiles.bio,
        bioPassed: profileBioPassedSql(),
        flair: profiles.flair,
        country: profiles.country,
        deletedAt: profiles.deletedAt,
        profileVisibility: profiles.profileVisibility,
        bannedAt: profiles.bannedAt,
      })
      .from(profiles)
      .where(eq(profiles.username, username))
      .limit(1),
    getBlockedUserIds(viewerId),
  ]);
  const row = rows[0];
  if (!row) return undefined;

  return toMobileMemberProfile(
    {
      userId: row.userId,
      username: row.username,
      displayName: row.displayName,
      avatarUrl: row.avatarUrl,
      checkedAvatarUrl: row.checkedAvatarUrl,
      bio: row.bio,
      bioPassed: row.bioPassed,
      flair: row.flair,
      country: row.country,
      deleted: row.deletedAt !== null,
      private: row.profileVisibility !== 'public',
      banned: row.bannedAt !== null,
    },
    viewerId,
    blockedIds,
    null,
    isAllowedFlair
  );
}

/**
 * The profile of `username` for the signed-in `viewerId`, or `undefined`
 * when there is no member the viewer may be shown under that name.
 *
 * `following` (the viewer follows this member) sits beside `self`, not in
 * `member`: `member` is what may be shown of the other member, and this is
 * the viewer's own state. It is always sent, false for the viewer's own
 * profile; the contract makes it optional only because older servers did not
 * send it.
 */
export async function loadMobileMemberProfile(
  viewerId: string,
  username: string
): Promise<MobileMemberProfileResponse | undefined> {
  const shown = await loadShownMember(viewerId, username);
  if (!shown) return undefined;

  // Read only for a member the viewer may see, so a hidden member costs no
  // rank or follow queries.
  const [achievedSlugs, following] = await Promise.all([
    getAchievedSlugsForUser(shown.member.userId),
    shown.self ? false : isFollowing(viewerId, shown.member.userId),
  ]);
  const rankSlug = resolveHighestAchievedSlug(achievedSlugs);
  return { ...shown, member: { ...shown.member, rankSlug }, following };
}

/**
 * The id of the member `username` names, or `null` exactly when
 * {@link loadMobileMemberProfile} would answer `undefined`: for a list shown
 * under the profile, which must be "not found" whenever the profile is.
 */
export async function findMobileMemberId(
  viewerId: string,
  username: string
): Promise<string | null> {
  const shown = await loadShownMember(viewerId, username);
  return shown?.member.userId ?? null;
}
