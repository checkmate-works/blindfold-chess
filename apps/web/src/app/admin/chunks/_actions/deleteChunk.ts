'use server';

// oxlint-disable-next-line ban/revalidate-path -- AdminDeleteButton has no router.refresh(); this revalidate is the only thing that removes the deleted row from the /admin/chunks list
import { revalidatePath } from 'next/cache';

import type { DeleteResult } from '@/app/admin/_lib/action-factories';
import { requireAdmin } from '@/app/admin/_lib/auth';
import { and, eq, isNull } from 'drizzle-orm';

import { autoRejectPendingEditRequests } from '@/lib/chunks/chunk-mutation-guards';
import { chunks, db } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';

/**
 * Soft-delete a chunk as an admin, recorded as `delete_chunk`.
 *
 * @param reason - Why, for the audit row. The chunk list's Delete button and
 *   the report queue call this without one and the row then has none, as
 *   before. The flagged-content queue asks the moderator for a reason and
 *   passes it; a reason that is given must be valid (`reasonRequired`,
 *   `reasonTooLong`), so that a blank one is not silently recorded as none.
 */
export async function deleteChunk(id: string, reason?: string): Promise<DeleteResult> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  if (!id) {
    return { error: 'Chunk ID is required' };
  }

  let auditReason: string | null = null;
  if (reason !== undefined) {
    const reasonResult = validateModerationReason(reason);
    if ('error' in reasonResult) {
      return reasonResult;
    }
    auditReason = reasonResult.trimmed;
  }

  // Idempotency guard: rows with `deletedAt IS NOT NULL` are treated as
  // non-existent here so a second delete attempt does not append another
  // `moderation_actions` row for the same target.
  const [chunk] = await db
    .select({
      id: chunks.id,
      userId: chunks.userId,
      representativeFen: chunks.representativeFen,
      title: chunks.title,
    })
    .from(chunks)
    .where(and(eq(chunks.id, id), isNull(chunks.deletedAt)))
    .limit(1);

  if (!chunk) {
    return { error: 'Chunk not found' };
  }

  const ipAddress = await getClientIp();

  const deletedAt = new Date();

  await db.transaction(async (tx) => {
    await tx.update(chunks).set({ deletedAt }).where(eq(chunks.id, id));

    // Nobody can review them once the chunk's pages are gone.
    await autoRejectPendingEditRequests(tx, [id], auth.userId, deletedAt);

    await logModerationAction(tx, {
      actorId: auth.userId,
      action: 'delete_chunk',
      targetType: 'chunk',
      targetId: id,
      reason: auditReason,
      metadata: {
        representativeFen: chunk.representativeFen,
        title: chunk.title,
        authorId: chunk.userId,
      },
      ipAddress,
    });
  });

  revalidatePath('/admin/chunks');
  return { success: true };
}
