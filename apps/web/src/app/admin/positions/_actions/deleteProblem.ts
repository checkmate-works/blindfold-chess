'use server';

import type { DeleteResult } from '@/app/admin/_lib/action-factories';

import { expireDailyPuzzle } from '@/lib/cache-expire';

import { softDeletePosition } from '../_lib/soft-delete-position';

/**
 * Soft-delete a puzzle or a position-memory problem from the flagged-content
 * queue, which lists both without telling them apart, recorded as
 * `delete_position`. The two lists' own deletes (`deletePuzzle`,
 * `deletePosition`) do the same for their one kind and ask for no reason.
 *
 * @param reason - Why, for the audit row.
 */
export async function deleteProblem(id: string, reason: string): Promise<DeleteResult> {
  const result = await softDeletePosition(id, {
    revalidatePaths: [
      '/admin/positions/puzzle',
      '/admin/positions/memory',
      `/admin/positions/memory/${id}`,
    ],
    // Already gone: a second delete must not add a second audit row.
    excludeAlreadyDeleted: true,
    reason,
  });

  // A featured puzzle must leave the Daily Puzzle card at once. Picking the
  // day's puzzle again is one small query, so the kind is not checked first.
  if ('success' in result) {
    expireDailyPuzzle();
  }

  return result;
}
