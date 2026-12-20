/**
 * Writing blocks: what happens when one member blocks or unblocks another,
 * shared by the web's block toggle on a profile page and the app's
 * `POST /api/mobile/v1/blocks` and `DELETE /api/mobile/v1/blocks/<userId>`.
 *
 * The side effects (the follow graph cut on a new block, the activity log
 * entry) are written here once so the two callers cannot drift apart. The
 * app gets two idempotent operations rather than the web's toggle because it
 * holds "blocked" and "unblocked" as separate actions (an undo, an unblock
 * from the list), and a toggle sent twice by a retry would undo itself.
 *
 * @design A block is reported to the operator, not only acted on
 *
 * Blocking is something a member does for themselves: it takes effect at
 * once and asks nothing of a moderator. But a member blocking another is
 * also a signal that something went wrong between them, and the operator of
 * a service with user-generated content is expected to hear it (Apple's App
 * Store review states it as "blocking should also notify the developer").
 * So a new block writes a `member_block` notification to the admin inbox
 * (`notifyAdmins`), in the transaction that inserts the block: the two exist
 * together or not at all. The inbox's daily email then tells the operator
 * how many blocks were made; nothing is sent from here, so no email provider
 * is on the path of a member's tap.
 *
 * The notification says only that a block happened. Who blocked whom is
 * personal data and stays out of it; the activity log entry is where that
 * is read (`/admin/activity-log?action=block`, and unblocks under
 * `?action=unblock`). The log is written fire-and-forget and can lose an
 * entry, which is why the notification is not derived from it.
 *
 * An unblock writes no notification and takes none back: the notification
 * cannot be matched to its block (it holds no ids), and a block that was
 * lifted an hour later is still something that happened between two
 * members. The daily email therefore counts blocks made, including those
 * lifted since.
 */
import type { MobileBlockedPlayer } from '@blindfold-chess/features/mobile-api';
import { and, desc, eq, isNull, or } from 'drizzle-orm';
import 'server-only';

import { notifyAdmins } from '@/lib/admin-notifications/notify';
import { db, presentableProfileJoinOn, profiles, userBlocks, userFollows } from '@/lib/db';
import type { DbTxOrDb } from '@/lib/db/types';
import { logActivityEvent } from '@/lib/users/activity-log';

/**
 * Removes the follows between two members in both directions: after a block
 * neither follows the other. `executor` lets a caller run it inside its own
 * transaction.
 */
export async function severFollowsBetween(
  a: string,
  b: string,
  executor: DbTxOrDb = db
): Promise<void> {
  await executor
    .delete(userFollows)
    .where(
      or(
        and(eq(userFollows.followerId, a), eq(userFollows.followingId, b)),
        and(eq(userFollows.followerId, b), eq(userFollows.followingId, a))
      )
    );
}

/**
 * Records a block or an unblock in the admin Activity Log (fire-and-forget).
 * The admin inbox links to these entries but is not built from them: a lost
 * log write must not make a block go unreported.
 */
export function logBlockChange(blockerId: string, blockedId: string, blocked: boolean): void {
  logActivityEvent({
    userId: blockerId,
    action: blocked ? 'block' : 'unblock',
    targetType: 'user',
    targetId: blockedId,
  });
}

/**
 * `blockerId` blocks `blockedId`; blocking someone already blocked succeeds
 * and changes nothing.
 *
 * Only a block that is new cuts the follows, notifies the operator and is
 * logged, so a retried request leaves one notification and one log entry.
 * The insert, the follow cut and the notification share a transaction: if
 * either failed after a committed insert, the retry would find the block
 * already there and never do it.
 *
 * The caller has checked that the two ids differ and that `blockedId` is a
 * member (`blockTargetExists`); the table's own constraints reject a self
 * block or an unknown user with an error rather than a silent no-op.
 */
export async function blockUser(
  blockerId: string,
  blockedId: string
): Promise<{ changed: boolean }> {
  const changed = await db.transaction(async (tx) => {
    const inserted = await tx
      .insert(userBlocks)
      .values({ blockerId, blockedId })
      .onConflictDoNothing()
      .returning({ id: userBlocks.id });
    if (inserted.length === 0) return false;
    await severFollowsBetween(blockerId, blockedId, tx);
    await notifyAdmins(tx, { kind: 'member_block' });
    return true;
  });
  if (changed) logBlockChange(blockerId, blockedId, true);
  return { changed };
}

/**
 * `blockerId` lifts their block on `blockedId`; lifting a block that does not
 * exist succeeds and changes nothing, and is not logged. Follows cut by the
 * block stay cut.
 */
export async function unblockUser(
  blockerId: string,
  blockedId: string
): Promise<{ changed: boolean }> {
  const deleted = await db
    .delete(userBlocks)
    .where(and(eq(userBlocks.blockerId, blockerId), eq(userBlocks.blockedId, blockedId)))
    .returning({ id: userBlocks.id });
  const changed = deleted.length > 0;
  if (changed) logBlockChange(blockerId, blockedId, false);
  return { changed };
}

/**
 * Whether `userId` is a member who can be blocked: a profile that is not
 * deleted. A suspended or private member can still be blocked, as on the
 * web, where the block page is reached by username whatever the target's
 * visibility.
 */
export async function blockTargetExists(userId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: profiles.id })
    .from(profiles)
    .where(and(eq(profiles.id, userId), isNull(profiles.deletedAt)))
    .limit(1);
  return row != null;
}

/**
 * The members `blockerId` has blocked, newest first.
 *
 * The names come through the same presentable-profile join as any other
 * member content, so a member who has since deleted their account or made
 * their profile private is listed by id with no names: the list still lets
 * the blocker lift the block, and shows no more than any other screen would.
 */
export async function listBlockedPlayers(blockerId: string): Promise<MobileBlockedPlayer[]> {
  const rows = await db
    .select({
      userId: userBlocks.blockedId,
      username: profiles.username,
      displayName: profiles.displayName,
      blockedAt: userBlocks.createdAt,
    })
    .from(userBlocks)
    .leftJoin(profiles, presentableProfileJoinOn(userBlocks.blockedId))
    .where(eq(userBlocks.blockerId, blockerId))
    .orderBy(desc(userBlocks.createdAt));

  return rows.map((row) => ({
    userId: row.userId,
    username: row.username,
    displayName: row.displayName,
    blockedAt: row.blockedAt.toISOString(),
  }));
}
