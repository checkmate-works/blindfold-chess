'use server';

import { and, eq, ne } from 'drizzle-orm';

import { CHUNK_EDIT_REQUEST_STATUS_REMOVED } from '@/lib/chunk-edit-requests/constants';
import { chunkEditRequests, db } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';
import { isValidUUID } from '@/lib/validations/uuid';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

/**
 * Remove a chunk edit request as an admin, with a required reason, recorded
 * as `remove_chunk_edit_request`: the "Remove content" of a
 * `chunk_edit_request` report, and the Remove of a flagged one.
 *
 * Any request can be removed, not only a pending one: an accepted, rejected
 * or withdrawn request stays in the list on its draft chunk's page with its
 * text. Its status becomes `removed`, which takes it out of every list, and
 * the row stays. The status it had goes to the audit row's metadata with the
 * text and the proposer.
 *
 * Removing an accepted request does not take its text back out of the chunk:
 * the chunk's title and description are the chunk's own, reported and removed
 * as the chunk.
 *
 * The row is locked before it is read, so the status recorded is the one the
 * removal replaced even when the owner resolves the request at that moment.
 *
 * The proposer is not notified, as with every other admin removal, and may
 * send another request for the chunk; a ban is what stops that.
 *
 * A missing or already-removed request is `removalFailed` (whose message
 * points the moderator at "Mark handled"), so repeating the call does not
 * append a second audit row for one removal.
 */
export async function removeChunkEditRequestAdmin(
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
        chunkId: chunkEditRequests.chunkId,
        proposerId: chunkEditRequests.proposerId,
        proposedTitle: chunkEditRequests.proposedTitle,
        proposedDescription: chunkEditRequests.proposedDescription,
        comment: chunkEditRequests.comment,
        status: chunkEditRequests.status,
        resolvedAt: chunkEditRequests.resolvedAt,
      })
      .from(chunkEditRequests)
      .where(
        and(
          eq(chunkEditRequests.id, requestId),
          ne(chunkEditRequests.status, CHUNK_EDIT_REQUEST_STATUS_REMOVED)
        )
      )
      .for('update');
    if (!request) return false;

    await tx
      .update(chunkEditRequests)
      .set({
        status: CHUNK_EDIT_REQUEST_STATUS_REMOVED,
        // An earlier resolution keeps its time; who removed it is in the audit log.
        resolvedAt: request.resolvedAt ?? new Date(),
      })
      .where(eq(chunkEditRequests.id, requestId));

    await logModerationAction(tx, {
      actorId: auth.userId,
      action: 'remove_chunk_edit_request',
      targetType: 'chunk_edit_request',
      targetId: requestId,
      reason: reasonResult.trimmed,
      metadata: {
        chunkId: request.chunkId,
        proposerId: request.proposerId,
        proposedTitle: request.proposedTitle,
        proposedDescription: request.proposedDescription,
        comment: request.comment,
        status: request.status,
      },
      ipAddress,
    });
    return true;
  });

  return removed ? { success: true } : { error: 'removalFailed' };
}
