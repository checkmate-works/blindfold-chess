'use server';

import { and, eq, isNull } from 'drizzle-orm';

import { db, gameComments } from '@/lib/db';
import { softDeleteGameComment } from '@/lib/db/game-comments';
import { logModerationAction } from '@/lib/moderation/audit';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

/**
 * Remove a shared-game comment as an admin (soft delete), with a required
 * reason, recorded as `delete_game_comment`.
 *
 * Until this existed only the comment's author could delete it, so a
 * reported comment was something members could report but nobody could
 * remove. The removal is the same soft delete the author's own delete does:
 * the thread keeps a tombstone so replies stay anchored, and every read path
 * already strips a deleted comment's body and author. The deleted body is
 * copied into the audit row's metadata, because the row itself keeps it only
 * until the author's account is erased.
 *
 * The author is not notified, as with every other admin removal: a notice
 * could help them work out who reported them.
 *
 * Already-deleted comments are `commentNotFound`, so repeating the call does
 * not append a second audit row for one removal.
 */
export async function deleteGameCommentAdmin(
  commentId: string,
  reason: string
): Promise<
  AdminActionResult<'unauthorized' | 'reasonRequired' | 'reasonTooLong' | 'commentNotFound'>
> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  const reasonResult = validateModerationReason(reason);
  if ('error' in reasonResult) {
    return reasonResult;
  }

  const [comment] = await db
    .select({
      gameId: gameComments.gameId,
      ply: gameComments.ply,
      authorId: gameComments.authorId,
      body: gameComments.body,
    })
    .from(gameComments)
    .where(and(eq(gameComments.id, commentId), isNull(gameComments.deletedAt)))
    .limit(1);

  if (!comment) {
    return { error: 'commentNotFound' };
  }

  const ipAddress = await getClientIp();

  await db.transaction(async (tx) => {
    await softDeleteGameComment(commentId, tx);
    await logModerationAction(tx, {
      actorId: auth.userId,
      action: 'delete_game_comment',
      targetType: 'game_comment',
      targetId: commentId,
      reason: reasonResult.trimmed,
      metadata: {
        body: comment.body,
        gameId: comment.gameId,
        ply: comment.ply,
        authorId: comment.authorId,
      },
      ipAddress,
    });
  });

  return { success: true };
}
