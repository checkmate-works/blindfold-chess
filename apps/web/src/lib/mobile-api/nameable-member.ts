import { type SQL, and, isNotNull, isNull, notInArray } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import 'server-only';

import { profiles } from '@/lib/db/schema';

/**
 * Whether the app may name another member to a viewer: an account that still
 * exists, a public profile with a username, no suspension, and no block
 * between the two, either way.
 *
 * Every place the app shows another member applies this, because a member
 * the viewer cannot name is one they cannot block or report from the row. It
 * is stated twice, for a row already read (this function) and for a query's
 * `WHERE` ({@link nameableMemberSql}); a change to the rule must update both.
 * The viewer's own rows, the text check and open reports are the caller's.
 *
 * `username` is `null` for a private or deleted profile
 * (`presentableProfileJoinOn`). `blockedIds` is everyone in a block
 * relationship with the viewer.
 */
export function isNameableMember(
  member: { userId: string | null; username: string | null; banned: boolean },
  blockedIds: ReadonlySet<string>
): boolean {
  return (
    member.userId !== null &&
    member.username !== null &&
    !member.banned &&
    !blockedIds.has(member.userId)
  );
}

/**
 * SQL twin of {@link isNameableMember} for the member `memberId` holds. Needs
 * `profiles` left-joined on `presentableProfileJoinOn(memberId)`, so that a
 * private or deleted profile joins as no profile and fails through its
 * missing username.
 */
export function nameableMemberSql(memberId: AnyPgColumn, blockedIds: readonly string[]): SQL {
  return and(
    isNotNull(memberId),
    isNotNull(profiles.username),
    isNull(profiles.bannedAt),
    blockedIds.length > 0 ? notInArray(memberId, [...blockedIds]) : undefined
  ) as SQL;
}
