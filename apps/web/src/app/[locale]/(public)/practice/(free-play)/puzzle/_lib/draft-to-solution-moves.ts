import type { PuzzleSolutionMove } from '@/lib/db/schema/positions';
import { normalizePuzzleMoves } from '@/lib/positions/validation';

/**
 * Map a draft's parallel `moves`/`notes` arrays into the
 * `PuzzleSolutionMove[]` shape the replay and mutation actions expect, the
 * notes trimmed as they are when stored. Shared by the last step of the
 * create flow and of the edit flow, whose draft payloads both carry `moves` + `notes`.
 */
export function draftToSolutionMoves(draft: {
  moves: string[];
  notes: string[];
}): PuzzleSolutionMove[] {
  return normalizePuzzleMoves(draft.moves.map((san, i) => ({ san, note: draft.notes[i] })));
}
