'use server';

import type { DeleteResult } from '@/app/admin/_lib/action-factories';

import { expireDailyPuzzle } from '@/lib/cache-expire';

import { softDeletePosition } from '../../_lib/soft-delete-position';

/** Soft-delete a puzzle as an admin, recorded as `delete_position`. */
export async function deletePuzzle(id: string): Promise<DeleteResult> {
  const result = await softDeletePosition(id, {
    revalidatePaths: ['/admin/positions/puzzle'],
    // Already gone: a second delete must not add a second audit row.
    excludeAlreadyDeleted: true,
  });

  // A featured puzzle must leave the Daily Puzzle card immediately, not at
  // the hourly revalidate. Cheap enough to skip checking pool membership.
  if ('success' in result) {
    expireDailyPuzzle();
  }

  return result;
}
