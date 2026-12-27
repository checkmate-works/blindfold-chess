import { getLevel } from '@blindfold-chess/features/exp';
import { eq } from 'drizzle-orm';

import { db, userExp } from './index';

/**
 * The user's `user_exp` running total. A user who has never saved a result
 * has no row and 0 Exp.
 */
export async function getUserTotalExp(userId: string): Promise<number> {
  const [row] = await db
    .select({ totalExp: userExp.totalExp })
    .from(userExp)
    .where(eq(userExp.userId, userId))
    .limit(1);
  return row?.totalExp ?? 0;
}

/**
 * The user's current level, derived from {@link getUserTotalExp} via the
 * shared level curve: Lv0 for a user who has never saved a result, the same
 * level the Exp UI shows them.
 *
 * Levels are read here rather than stored: `user_exp.total_exp` is the one
 * fact the ledger keeps, and the curve (`getLevel`) is code, so a change to
 * the curve re-levels everyone consistently with no backfill.
 */
export async function getUserLevel(userId: string): Promise<number> {
  return getLevel(await getUserTotalExp(userId));
}
