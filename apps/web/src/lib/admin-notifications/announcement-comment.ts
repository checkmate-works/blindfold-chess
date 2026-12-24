import { and, eq } from 'drizzle-orm';
import 'server-only';

import { userRoles } from '@/lib/db';
import type { DbTx } from '@/lib/db/types';

import { notifyAdmins } from './notify';

/**
 * Tells the operators that a member wrote a comment, or a reply to one,
 * under an announcement (お知らせへのコメントの運営通知).
 *
 * An announcement has no member as its author, so the members' notifications
 * have nobody to tell about a comment on it; the operators who wrote it hear
 * of it here instead. Call it in the transaction that inserts the comment.
 *
 * A comment written by an admin writes nothing: the operators answering
 * under their own announcement already know about it.
 */
export async function notifyAdminsOfAnnouncementComment(tx: DbTx, authorId: string): Promise<void> {
  const [adminRole] = await tx
    .select({ id: userRoles.id })
    .from(userRoles)
    .where(and(eq(userRoles.userId, authorId), eq(userRoles.role, 'admin')))
    .limit(1);
  if (adminRole) return;
  await notifyAdmins(tx, { kind: 'announcement_comment' });
}
