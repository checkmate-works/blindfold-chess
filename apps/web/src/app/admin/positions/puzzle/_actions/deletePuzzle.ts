'use server';

import type { DeleteResult } from '@/app/admin/_lib/action-factories';

import { softDeletePosition } from '../../_lib/soft-delete-position';

/** Soft-delete a puzzle as an admin, recorded as `delete_position`. */
export async function deletePuzzle(id: string): Promise<DeleteResult> {
  return softDeletePosition(id, {
    revalidatePaths: ['/admin/positions/puzzle'],
    // Already gone: a second delete must not add a second audit row.
    excludeAlreadyDeleted: true,
  });
}
