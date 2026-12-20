'use server';

import { and, eq, isNull } from 'drizzle-orm';

import { db, games } from '@/lib/db';
import { softDeleteSharedGame } from '@/lib/db/games-write';
import { logModerationAction } from '@/lib/moderation/audit';
import { validateModerationReason } from '@/lib/moderation/validate-reason';
import { getClientIp } from '@/lib/security/client-ip';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

/**
 * Take a published game down as an admin (soft delete), with a required
 * reason, recorded as `delete_game`. The "Remove content" of a `game`
 * report: what members report is the game's title and description, and the
 * game is the only thing that can be removed to take them down.
 *
 * The removal is the one the game's own author does (`softDeleteSharedGame`:
 * stamps `deleted_at`, leaves `status` alone, and drops the cached replay
 * GIFs), so every read path that already hides a game its author deleted
 * hides this one too. The title, description and author are copied into the
 * audit row's metadata, which is what survives of them.
 *
 * The audit row is written in a transaction that is committed only after
 * the game is deleted: when the delete fails, no audit row claims it
 * happened. `softDeleteSharedGame` takes no transaction, so the two are not
 * one atomic write; the window left is the commit of the audit row failing
 * after the game is already down, which a retry then answers with
 * `removalFailed` and the report's "Mark handled" closes.
 *
 * The author is not notified, as with every other admin removal: a notice
 * could help them work out who reported them.
 *
 * A missing or already-deleted game is `removalFailed` (whose message points
 * the moderator at "Mark handled"), so repeating the call does not append a
 * second audit row for one removal. Reached only from a report's resolution,
 * which answers `removalFailed` for every failed removal anyway.
 */
export async function deleteGameAdmin(
  gameId: string,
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

  const [game] = await db
    .select({
      authorId: games.authorId,
      title: games.title,
      description: games.description,
      status: games.status,
    })
    .from(games)
    .where(and(eq(games.id, gameId), isNull(games.deletedAt)))
    .limit(1);

  if (!game) {
    return { error: 'removalFailed' };
  }

  const ipAddress = await getClientIp();

  await db.transaction(async (tx) => {
    await logModerationAction(tx, {
      actorId: auth.userId,
      action: 'delete_game',
      targetType: 'game',
      targetId: gameId,
      reason: reasonResult.trimmed,
      metadata: {
        title: game.title,
        description: game.description,
        status: game.status,
        authorId: game.authorId,
      },
      ipAddress,
    });
    await softDeleteSharedGame(gameId);
  });

  return { success: true };
}
