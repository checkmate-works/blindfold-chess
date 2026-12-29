'use server';

import { eq } from 'drizzle-orm';

import { db, positionContentRevisions } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';
import { isValidUUID } from '@/lib/validations/uuid';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

/**
 * Remove one edit from a problem's edit history as an admin, with a required
 * reason, recorded as `remove_problem_revision`: the Remove of a flagged edit
 * in the review queue.
 *
 * Only the record of that one edit goes: the row is deleted from
 * `position_content_revisions`, and the problem keeps its current title,
 * description, position and solution. A problem whose current text breaks the
 * rules is removed as the problem. Without this action the past words, which
 * the web's history page shows whatever their verdict, could only be taken
 * down with the whole problem.
 *
 * The same words can be in a second row: what one edit wrote is the "before"
 * of the next edit that replaced it. Each row has its own verdict and is in
 * the queue on its own, so each is removed on its own; this action does not
 * look for the others.
 *
 * @design Deleted, not marked as removed
 * The history has no status or `deleted_at`, and every reader of it (the web
 * page, the app, the "Edited" link's count) would have to learn to skip a
 * marked row. The audit row keeps the whole of what was deleted: the changes,
 * the problem, the editor and the time of the edit.
 *
 * The editor is not notified, as with every other admin removal.
 *
 * A missing or already-removed row is `removalFailed`. The DELETE itself
 * decides that, so two moderators removing one edit at the same time append
 * one audit row, not two.
 */
export async function removeProblemRevisionAdmin(
  revisionId: string,
  reason: string
): Promise<
  AdminActionResult<'unauthorized' | 'reasonRequired' | 'reasonTooLong' | 'removalFailed'>
> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  const reasonResult = validateModerationReason(reason);
  if ('error' in reasonResult) {
    return reasonResult;
  }
  if (!isValidUUID(revisionId)) {
    return { error: 'removalFailed' };
  }

  const ipAddress = await getClientIp();

  const removed = await db.transaction(async (tx) => {
    const [revision] = await tx
      .delete(positionContentRevisions)
      .where(eq(positionContentRevisions.id, revisionId))
      .returning({
        positionId: positionContentRevisions.positionId,
        editorId: positionContentRevisions.editorId,
        changes: positionContentRevisions.changes,
        createdAt: positionContentRevisions.createdAt,
      });
    if (!revision) return false;

    await logModerationAction(tx, {
      actorId: auth.userId,
      action: 'remove_problem_revision',
      targetType: 'problem_revision',
      targetId: revisionId,
      reason: reasonResult.trimmed,
      metadata: {
        positionId: revision.positionId,
        editorId: revision.editorId,
        changes: revision.changes,
        editedAt: revision.createdAt.toISOString(),
      },
      ipAddress,
    });
    return true;
  });

  return removed ? { success: true } : { error: 'removalFailed' };
}
