import { eq } from 'drizzle-orm';
import 'server-only';

import { puzzleSolutions } from '@/lib/db';
import { diffSolutionMoves } from '@/lib/db/diff-fields';
import type { PuzzleSolutionMove } from '@/lib/db/schema/positions';
import type { DbTx } from '@/lib/db/types';

import type { ExtraRevisionChanges } from './user-position-mutations';

/**
 * Replace the solution of the puzzle `positionId` with `moves` (already
 * validated and normalized), and return the old → new change for the edit's
 * revision row, or `undefined` when the solution is the same. Meant as the
 * `applyExtraWrites` of `updatePositionEntry` / `updatePositionEntryForUser`:
 * `tx` is the transaction of the rest of the edit.
 *
 * Every way of editing a puzzle (the web's Server Action, the mobile API)
 * writes its solution through here, so the edit history records a changed
 * solution the same way whichever one the author used.
 *
 * The `puzzle_solutions` row is replaced wholesale (delete + insert) rather
 * than diff-applied: there is at most one row per puzzle in normal use, and
 * replacing keeps an edit symmetric with a creation. The rows are still read
 * back before the delete so the old vs. new solution moves can be diffed; the
 * schema allows more than one row per position (alternative solutions), so
 * the diff compares the full old vs. new row sets rather than assuming a
 * single row.
 */
export async function replacePuzzleSolution(
  tx: DbTx,
  positionId: string,
  moves: PuzzleSolutionMove[]
): Promise<ExtraRevisionChanges | undefined> {
  const existingRows = await tx
    .select({ solutionMoves: puzzleSolutions.solutionMoves })
    .from(puzzleSolutions)
    .where(eq(puzzleSolutions.positionId, positionId));

  await tx.delete(puzzleSolutions).where(eq(puzzleSolutions.positionId, positionId));
  await tx.insert(puzzleSolutions).values({ positionId, solutionMoves: moves });

  const solutionMovesChange = diffSolutionMoves(
    existingRows.map((row) => row.solutionMoves),
    [moves]
  );
  return solutionMovesChange ? { solutionMoves: solutionMovesChange } : undefined;
}
