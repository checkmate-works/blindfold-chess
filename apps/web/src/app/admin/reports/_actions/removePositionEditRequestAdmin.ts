'use server';

import { and, eq, ne } from 'drizzle-orm';

import { db, positionEditRequests } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { POSITION_EDIT_REQUEST_STATUS_REMOVED } from '@/lib/position-edit-requests/constants';
import { getClientIp } from '@/lib/security/client-ip';
import { isValidUUID } from '@/lib/validations/uuid';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

/**
 * Remove an edit request for a problem as an admin, with a required reason,
 * recorded as `remove_position_edit_request`: the "Remove content" of a
 * `position_edit_request` report, and the Remove of a flagged one.
 *
 * Any request can be removed, not only a pending one: an accepted, rejected
 * or withdrawn request stays in the list on the problem's suggestions page
 * with its comment. Its status becomes `removed`, which takes it out of every
 * list, and the row stays. The status it had goes to the audit row's metadata
 * with the comment, the proposed tags and the proposer.
 *
 * Removing an accepted request does not take its tags back off the problem:
 * a tag is a theme of the glossary or a chunk with a page of its own, the
 * problem's links are the problem's own, and what was wrong with the request
 * is its comment.
 *
 * The row is locked before it is read, so the status recorded is the one the
 * removal replaced even when the owner resolves the request at that moment.
 *
 * The proposer is not notified, as with every other admin removal, and may
 * send another request for the problem; a ban is what stops that.
 *
 * A missing or already-removed request is `removalFailed` (whose message
 * points the moderator at "Mark handled"), so repeating the call does not
 * append a second audit row for one removal.
 */
export async function removePositionEditRequestAdmin(
  requestId: string,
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
  if (!isValidUUID(requestId)) {
    return { error: 'removalFailed' };
  }

  const ipAddress = await getClientIp();

  const removed = await db.transaction(async (tx) => {
    const [request] = await tx
      .select({
        positionId: positionEditRequests.positionId,
        proposerId: positionEditRequests.proposerId,
        proposedThemeIds: positionEditRequests.proposedThemeIds,
        proposedChunkIds: positionEditRequests.proposedChunkIds,
        comment: positionEditRequests.comment,
        status: positionEditRequests.status,
        resolvedAt: positionEditRequests.resolvedAt,
      })
      .from(positionEditRequests)
      .where(
        and(
          eq(positionEditRequests.id, requestId),
          ne(positionEditRequests.status, POSITION_EDIT_REQUEST_STATUS_REMOVED)
        )
      )
      .for('update');
    if (!request) return false;

    await tx
      .update(positionEditRequests)
      .set({
        status: POSITION_EDIT_REQUEST_STATUS_REMOVED,
        // An earlier resolution keeps its time; who removed it is in the audit log.
        resolvedAt: request.resolvedAt ?? new Date(),
      })
      .where(eq(positionEditRequests.id, requestId));

    await logModerationAction(tx, {
      actorId: auth.userId,
      action: 'remove_position_edit_request',
      targetType: 'position_edit_request',
      targetId: requestId,
      reason: reasonResult.trimmed,
      metadata: {
        positionId: request.positionId,
        proposerId: request.proposerId,
        proposedThemeIds: request.proposedThemeIds,
        proposedChunkIds: request.proposedChunkIds,
        comment: request.comment,
        status: request.status,
      },
      ipAddress,
    });
    return true;
  });

  return removed ? { success: true } : { error: 'removalFailed' };
}
