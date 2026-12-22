/**
 * Writing follows: what happens when one member follows or unfollows
 * another, shared by the web's follow toggle (`toggleFollow`) and the app's
 * `POST` and `DELETE /api/mobile/v1/members/<username>/follow`.
 *
 * The side effects (the activity log entry, the notification to the followed
 * member) are written here once so the two callers cannot drift apart. The
 * app gets two idempotent operations rather than the web's toggle because a
 * toggle sent twice, by a retry after a lost answer or by a double tap, would
 * undo itself; a request that says which way it goes ends in the same state
 * however often it arrives.
 *
 * Only a change has side effects: a follow that is new notifies and is
 * logged, an unfollow that removed a row is logged. A request sent again
 * therefore leaves one notification and one log entry, not two.
 *
 * What differs between the callers stays with them: signing in, the rate
 * limit, finding the member and what to answer when there is none to show
 * (the web says that a block is the reason, the app must not), and
 * revalidating the web's pages. So nothing here checks for a block; each
 * caller does before it follows, in the way that fits its answer.
 */
import { and, eq } from 'drizzle-orm';
import 'server-only';

import { db, profiles, userFollows } from '@/lib/db';
import { createNotification } from '@/lib/notifications/notification';
import { logActivityEvent } from '@/lib/users/activity-log';

/**
 * `followerId` follows `followingId`; following someone already followed
 * succeeds and changes nothing.
 *
 * The caller has checked that the two ids differ, that `followingId` is a
 * member the follower may see, and that neither has blocked the other. The
 * table's own constraints reject a self follow or an unknown user with an
 * error, but nothing below this function stops a follow across a block.
 */
export async function followUser(
  followerId: string,
  followingId: string
): Promise<{ changed: boolean }> {
  const inserted = await db
    .insert(userFollows)
    .values({ followerId, followingId })
    .onConflictDoNothing()
    .returning({ id: userFollows.id });
  if (inserted.length === 0) return { changed: false };

  logActivityEvent({
    userId: followerId,
    action: 'follow',
    targetType: 'user',
    targetId: followingId,
  });
  createNotification({
    userId: followingId,
    actorId: followerId,
    type: 'follow',
    targetType: 'user',
    targetId: followingId,
  });
  return { changed: true };
}

/**
 * `followerId` stops following `followingId`; unfollowing someone not
 * followed succeeds, changes nothing and is not logged. The followed member
 * is never told.
 */
export async function unfollowUser(
  followerId: string,
  followingId: string
): Promise<{ changed: boolean }> {
  const deleted = await db
    .delete(userFollows)
    .where(and(eq(userFollows.followerId, followerId), eq(userFollows.followingId, followingId)))
    .returning({ id: userFollows.id });
  if (deleted.length === 0) return { changed: false };

  logActivityEvent({
    userId: followerId,
    action: 'unfollow',
    targetType: 'user',
    targetId: followingId,
  });
  return { changed: true };
}

/**
 * {@link unfollowUser} for a member named by username.
 *
 * The lookup asks nothing about whether the follower may still see the
 * member: one who has since gone private, been suspended or deleted their
 * account can still be unfollowed. A username nobody has is "not changed"
 * rather than an error, because "you do not follow them" is true of it too.
 * That lets the caller give one answer in every case, which discloses
 * neither that a member exists nor why they are hidden.
 */
export async function unfollowByUsername(
  followerId: string,
  username: string
): Promise<{ changed: boolean }> {
  const [member] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(eq(profiles.username, username))
    .limit(1);
  return member ? unfollowUser(followerId, member.id) : { changed: false };
}
