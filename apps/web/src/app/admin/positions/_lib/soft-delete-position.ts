// oxlint-disable-next-line ban/revalidate-path -- the admin delete flows built on this helper have no router.refresh(); revalidating the configured list/detail paths is their only re-render path
import { revalidatePath } from 'next/cache';

import type { DeleteResult } from '@/app/admin/_lib/action-factories';
import { requireAdmin } from '@/app/admin/_lib/auth';
import { and, eq, isNull } from 'drizzle-orm';

import { expireDailyPuzzle, expireGlossaryTermPositions } from '@/lib/cache-expire';
import { db, positions } from '@/lib/db';
import { listTermSlugsOfPosition } from '@/lib/glossary/position-term-slugs';
import { logModerationAction } from '@/lib/moderation/audit';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';

type SoftDeletePositionConfig = {
  /** Paths to revalidate after a successful delete. */
  revalidatePaths: readonly string[];
  /**
   * When true, rows with `deletedAt IS NOT NULL` are observed as not found.
   * This is the idempotency guard so a second delete attempt does not append
   * another `moderation_actions` row for the same target.
   */
  excludeAlreadyDeleted?: boolean;
  /**
   * Why, for the audit row. The list pages delete without one. One that is
   * given must be valid (`reasonRequired`, `reasonTooLong`), so that a blank
   * reason is not silently recorded as none.
   */
  reason?: string;
};

/**
 * Shared soft-delete + audit-log logic for admin position delete actions
 * (`deletePuzzle`, `deletePosition`, `deleteProblem`). The base function lives in a plain
 * module and each `'use server'` action file wraps it in an async function
 * declaration, because a `'use server'` file may export nothing else — a
 * re-export of this function would fail the build.
 */
export async function softDeletePosition(
  id: string,
  config: SoftDeletePositionConfig
): Promise<DeleteResult> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  if (!id) {
    return { error: 'Position ID is required' };
  }

  let auditReason: string | null = null;
  if (config.reason !== undefined) {
    const reasonResult = validateModerationReason(config.reason);
    if ('error' in reasonResult) {
      return reasonResult;
    }
    auditReason = reasonResult.trimmed;
  }

  const where = config.excludeAlreadyDeleted
    ? and(eq(positions.id, id), isNull(positions.deletedAt))
    : eq(positions.id, id);

  const [position] = await db
    .select({
      id: positions.id,
      userId: positions.userId,
      type: positions.type,
      fen: positions.fen,
      title: positions.title,
    })
    .from(positions)
    .where(where)
    .limit(1);

  if (!position) {
    return { error: 'Position not found' };
  }

  const ipAddress = await getClientIp();
  const termSlugs = await listTermSlugsOfPosition({ positionId: id });

  await db.transaction(async (tx) => {
    await tx.update(positions).set({ deletedAt: new Date() }).where(eq(positions.id, id));

    await logModerationAction(tx, {
      actorId: auth.userId,
      action: 'delete_position',
      targetType: 'position',
      targetId: id,
      reason: auditReason,
      metadata: {
        positionType: position.type,
        fen: position.fen,
        title: position.title,
        authorId: position.userId,
      },
      ipAddress,
    });
  });

  expireGlossaryTermPositions(termSlugs);
  // A featured puzzle must leave the Daily Puzzle card immediately, not at
  // the hourly revalidate. Cheap enough to skip checking pool membership.
  if (position.type === 'puzzle') expireDailyPuzzle();
  for (const path of config.revalidatePaths) {
    revalidatePath(path);
  }

  return { success: true };
}
