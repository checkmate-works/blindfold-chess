'use server';

import type { CreateRepertoireResult } from '@/lib/repertoires/mutations';
import { createRepertoireEntry } from '@/lib/repertoires/mutations';
import type { RepertoireImportInput } from '@/lib/repertoires/validation';

/**
 * Create a repertoire (型) for the current user from a pasted PGN.
 *
 * No `revalidatePath`: /repertoires is a dynamic route and
 * `RepertoireImportForm` `router.push`es to the new course on success, so the
 * navigation re-queries the list on its own. See the note on
 * `performEntityToggleLike` in `@/lib/db/like-actions`.
 */
export async function createRepertoire(
  input: RepertoireImportInput
): Promise<CreateRepertoireResult> {
  // Copied field by field: the input crosses the network, so anything else a
  // caller sends along is dropped here.
  const result = await createRepertoireEntry({
    name: input.name,
    side: input.side,
    phase: input.phase,
    description: input.description,
    pgn: input.pgn,
    visibility: input.visibility,
    openingIds: input.openingIds,
    annotations: input.annotations,
    shapes: input.shapes,
  });
  return result;
}
