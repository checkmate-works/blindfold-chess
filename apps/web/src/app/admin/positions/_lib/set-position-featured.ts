// eslint-disable-next-line ban/revalidate-path -- FeaturePositionToggle relies on this revalidate for its re-render (see its TSDoc); there is no router.refresh() in that flow
import { revalidatePath } from 'next/cache';

import { requireAdmin } from '@/app/admin/_lib/auth';
import { and, eq, isNull } from 'drizzle-orm';

import type { ActionResult } from '@/lib/action-types';
import { db, featuredMemoryPositions, featuredPuzzles, positions } from '@/lib/db';
import { logModerationAction } from '@/lib/moderation/audit';
import type { PositionKind } from '@/lib/positions/kind';
import { getClientIp } from '@/lib/security/client-ip';

/**
 * Each kind's curated pool and its audit actions. Read inside the action, not
 * at module load, so a test that mocks `@/lib/db` for one kind need not
 * declare the other kind's table.
 */
function poolOf(kind: PositionKind) {
  return kind === 'puzzle'
    ? ({
        table: featuredPuzzles,
        feature: 'feature_puzzle',
        unfeature: 'unfeature_puzzle',
        notFound: 'Puzzle not found',
      } as const)
    : ({
        table: featuredMemoryPositions,
        feature: 'feature_memory_position',
        unfeature: 'unfeature_memory_position',
        notFound: 'Position not found',
      } as const);
}

/**
 * Add a position to, or remove it from, its kind's curated pool
 * (`featured_puzzles` / `featured_memory_positions`).
 *
 * Featuring requires a live position of that kind (right `type`, not
 * soft-deleted) — this is where the pool's type invariant is enforced, since
 * the FK alone cannot express it. Unfeaturing skips the soft-delete check so
 * a stale pool row can always be cleaned up after the position was removed.
 *
 * Idempotent: repeating a request the pool already satisfies (double-click,
 * stale list) succeeds without writing a duplicate audit row.
 *
 * The base of `setPuzzleFeatured` and `setMemoryPositionFeatured`. It lives
 * in a plain module and each `'use server'` file wraps it, because a
 * `'use server'` file may export only async function declarations — a
 * re-export of this function would fail the build.
 */
export async function setPositionFeatured(
  kind: PositionKind,
  id: string,
  featured: boolean
): Promise<ActionResult> {
  const auth = await requireAdmin();
  if ('error' in auth) {
    return auth;
  }

  if (!id) {
    return { error: 'Position ID is required' };
  }

  const pool = poolOf(kind);
  const conditions = [eq(positions.id, id), eq(positions.type, kind)];
  if (featured) {
    conditions.push(isNull(positions.deletedAt));
  }

  const [position] = await db
    .select({ id: positions.id, title: positions.title, userId: positions.userId })
    .from(positions)
    .where(and(...conditions))
    .limit(1);

  if (!position) {
    return { error: pool.notFound };
  }

  const ipAddress = await getClientIp();

  await db.transaction(async (tx) => {
    const changedRows = featured
      ? await tx
          .insert(pool.table)
          .values({ positionId: id })
          .onConflictDoNothing()
          .returning({ positionId: pool.table.positionId })
      : await tx
          .delete(pool.table)
          .where(eq(pool.table.positionId, id))
          .returning({ positionId: pool.table.positionId });

    if (changedRows.length > 0) {
      await logModerationAction(tx, {
        actorId: auth.userId,
        action: featured ? pool.feature : pool.unfeature,
        targetType: 'position',
        targetId: id,
        reason: null,
        metadata: {
          title: position.title,
          authorId: position.userId,
        },
        ipAddress,
      });
    }
  });

  revalidatePath(`/admin/positions/${kind}`);

  return { success: true };
}
