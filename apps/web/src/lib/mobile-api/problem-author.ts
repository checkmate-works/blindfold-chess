/**
 * The author of a puzzle or position-memory problem as the app is sent it: the second place, after the challenge leaderboards, where the app
 * shows another member.
 */
import type { MobileProblemAuthorResponse } from '@blindfold-chess/features/mobile-api';
import 'server-only';

import { db } from '@/lib/db';
import { presentableProfileJoinOn } from '@/lib/db/profile-select';
import { positions, profiles } from '@/lib/db/schema';
import { getBlockedUserIds } from '@/lib/moderation/block';
import type { PositionKind } from '@/lib/positions/kind';
import { isValidUUID } from '@/lib/validations/uuid';

import { isNameableMember } from './nameable-member';
import { offeredProblemSql } from './offered-problem';
import { mobilePlayerColumns, toMobilePlayer } from './player';
import { countShownPositionEditRequests } from './position-edit-requests';

/** The author's row as the query hands it back, before the viewer is known. */
export type ProblemAuthorRow = {
  /** `null` once the author's account was deleted. */
  userId: string | null;
  /** `null` when the profile is private or deleted, or there is none. */
  username: string | null;
  displayName: string | null;
  /** The avatar only when the image check passed the URL the profile holds. */
  checkedAvatarUrl: string | null;
  /** The author's account is suspended. */
  banned: boolean;
};

const NOBODY: MobileProblemAuthorResponse = { author: null, self: false };

/**
 * What the app may show of a problem's author to `viewerId`.
 *
 * Only the username, the display name and an avatar that passed the content
 * check leave the server, built field by field as a leaderboard row is
 * (`toMobileLeaderboardEntry`): each is checked when it is written, and the
 * app may show of another member only what something filters.
 *
 * `author` is `null`, and the app then draws the problem with no author,
 * when there is no one the viewer may be shown:
 *
 * - the account was deleted, or the profile is private (as the web draws
 *   such an author anonymous);
 * - the author is suspended: a ban is how a moderator takes a bad username
 *   out of the app at once, so it must take it off here as it takes the
 *   member off the leaderboards;
 * - the viewer and the author are in a block relationship, either way. A
 *   featured problem itself stays: it is in the app because an operator
 *   featured it, and a block hides the member, not the operator's selection
 *   (one nobody featured is not offered at all);
 * - the viewer is the author. `self` is then true and the app names the
 *   viewer from the account it already holds, own avatar included whether
 *   or not it passed the check, as on the viewer's own leaderboard row.
 */
export function toMobileProblemAuthor(
  row: ProblemAuthorRow,
  viewerId: string,
  blockedIds: readonly string[]
): MobileProblemAuthorResponse {
  if (row.userId === viewerId) return { author: null, self: true };
  if (!isNameableMember(row, new Set(blockedIds))) return NOBODY;
  return { author: toMobilePlayer(row), self: false };
}

/**
 * The author of the problem `id` for a signed-in viewer
 * (`GET /puzzles/[id]/author`, `GET /position-memory/[id]/author`), or
 * `undefined` when `id` is not a problem of `kind` the app offers the viewer.
 * Their own answers `self`.
 *
 * The answer also counts the pending tag suggestions the viewer would be
 * listed (`pendingEditRequests`): the problem's page asks who wrote it
 * anyway, and the row that leads to the suggestions needs the number from
 * the same moment, so it rides along instead of costing the page a request.
 *
 * A failed read of the viewer's blocks is thrown, not degraded, as on the
 * leaderboard: an answer that could not apply them would show the viewer a
 * member they blocked.
 */
export async function loadMobileProblemAuthor(
  viewerId: string,
  kind: PositionKind,
  id: string
): Promise<MobileProblemAuthorResponse | undefined> {
  if (!isValidUUID(id)) return undefined;
  const [rows, blockedIds] = await Promise.all([
    db
      .select({
        userId: positions.userId,
        ...mobilePlayerColumns(),
      })
      .from(positions)
      // A private or deleted profile joins as no profile at all, so its
      // names never leave the query.
      .leftJoin(profiles, presentableProfileJoinOn(positions.userId))
      .where(offeredProblemSql(kind, id, viewerId))
      .limit(1),
    getBlockedUserIds(viewerId),
  ]);
  const row = rows[0];
  if (!row) return undefined;
  return {
    ...toMobileProblemAuthor(
      {
        userId: row.userId,
        username: row.username,
        displayName: row.displayName,
        checkedAvatarUrl: row.checkedAvatarUrl,
        banned: row.bannedAt !== null,
      },
      viewerId,
      blockedIds
    ),
    pendingEditRequests: await countShownPositionEditRequests(viewerId, {
      id,
      ownerId: row.userId,
      blockedIds,
    }),
  };
}
