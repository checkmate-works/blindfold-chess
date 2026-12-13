import {
  type PositionDraftKind,
  isPositionDraftKind,
  readPositionDraftPayload,
} from '@blindfold-chess/features/position-draft';
import { and, eq } from 'drizzle-orm';
import 'server-only';

import { positionDrafts, puzzleSolutions } from '@/lib/db';
import type { PositionKind } from '@/lib/positions/kind';
import {
  type CreatePositionEntryResult,
  createPositionEntryForUser,
} from '@/lib/positions/user-position-mutations';
import {
  normalizePuzzleMoves,
  validatePositionMutationData,
  validatePuzzleMutationData,
} from '@/lib/positions/validation';

import { resolvePositionDraftReferences } from './references';
import { type PositionDraftRow, getPositionDraftForUser } from './store';

// A draft publishes as the `positions.type` of its kind, so the two unions
// must name the same set. This alias fails to compile when one of them gains
// or loses a member without the other.
type Same<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;
type Assert<T extends true> = T;
type _DraftKindsMatchPositionKinds = Assert<Same<PositionDraftKind, PositionKind>>;

export type PublishPositionDraftResult =
  CreatePositionEntryResult | { error: 'draftConflict'; current: PositionDraftRow };

/**
 * Thrown inside the publish transaction when the draft row could not be
 * deleted at the revision the publish started from, so the new position is
 * rolled back with it.
 */
class DraftChangedDuringPublishError extends Error {
  constructor() {
    super('The position draft changed or was removed while it was being published');
    this.name = 'DraftChangedDuringPublishError';
  }
}

/**
 * Publish the member's draft `id` as a new puzzle or position-memory entry,
 * from the stored row rather than from content the client sends, at the
 * revision the client last saw (`baseRevision`).
 *
 * In order: a draft that is missing, someone else's or of another kind is
 * `notFound`; one saved since `baseRevision` is `draftConflict` with the
 * current row; one this build cannot read is `draftUnreadable`; one whose
 * tags are no longer all live is `draftTagsChanged`, so the editor reloads and
 * shows the member what was dropped instead of publishing without it. An
 * unusable fork source is refused by the creation core as `fork_source_*`.
 * Everything else the creation core checks (profile, terms, field
 * validation) answers with its own error.
 *
 * Atomicity: the position is created and the draft deleted in one
 * transaction. The delete runs in `applyExtraWrites` and matches only the
 * same id, user and `revision = baseRevision`; when it deletes nothing — the
 * draft was saved, published or discarded by another request in the
 * meantime — it throws, and the new position rolls back with it. That is
 * what stops a double publish from two devices or a double click. The two
 * steps cannot be separate: deleting the draft first loses the work when the
 * publish then fails, and publishing first leaves a draft that can be
 * published a second time when the delete fails. The rolled-back attempt
 * sends no notification and evaluates no rank, because those run only after
 * the commit. It is answered from the row as it now is: `draftConflict` when
 * it still exists, `notFound` when it is gone.
 */
export async function publishPositionDraftForUser(
  userId: string,
  id: string,
  input: { kind: unknown; baseRevision: unknown }
): Promise<PublishPositionDraftResult> {
  if (!isPositionDraftKind(input.kind)) {
    return { error: 'notFound' };
  }
  const kind = input.kind;
  if (
    typeof input.baseRevision !== 'number' ||
    !Number.isSafeInteger(input.baseRevision) ||
    input.baseRevision <= 0
  ) {
    return { error: 'draftInvalid' };
  }
  const baseRevision = input.baseRevision;

  const row = await getPositionDraftForUser(userId, id);
  if (!row || row.kind !== kind) {
    return { error: 'notFound' };
  }
  if (row.revision !== baseRevision) {
    return { error: 'draftConflict', current: row };
  }

  const read = readPositionDraftPayload(row.kind, row.payload);
  if (read.status === 'unreadable') {
    return { error: 'draftUnreadable' };
  }
  const resolved = await resolvePositionDraftReferences(userId, kind, read.payload);
  if (resolved.report.droppedThemeIds.length > 0 || resolved.report.droppedChunkIds.length > 0) {
    return { error: 'draftTagsChanged' };
  }
  const payload = resolved.payload;
  const solutionMoves = normalizePuzzleMoves(payload.solution);
  const data = {
    fen: payload.fen,
    title: payload.title,
    description: payload.description === '' ? null : payload.description,
    themeIds: payload.themeIds,
    chunkIds: payload.chunkIds,
    forkedFromId: payload.forkedFromId,
  };

  try {
    return await createPositionEntryForUser({
      userId,
      kind,
      data,
      validate: (validatedUserId) =>
        kind === 'puzzle'
          ? validatePuzzleMutationData({ ...data, solutionMoves, userId: validatedUserId })
          : validatePositionMutationData({ ...data, userId: validatedUserId }),
      applyExtraWrites: async (tx, positionId) => {
        if (kind === 'puzzle') {
          await tx.insert(puzzleSolutions).values({ positionId, solutionMoves });
        }
        const deleted = await tx
          .delete(positionDrafts)
          .where(
            and(
              eq(positionDrafts.id, row.id),
              eq(positionDrafts.userId, userId),
              eq(positionDrafts.revision, baseRevision)
            )
          )
          .returning({ id: positionDrafts.id });
        if (deleted.length === 0) {
          throw new DraftChangedDuringPublishError();
        }
      },
    });
  } catch (error) {
    if (!(error instanceof DraftChangedDuringPublishError)) throw error;
    const current = await getPositionDraftForUser(userId, id);
    return current ? { error: 'draftConflict', current } : { error: 'notFound' };
  }
}
