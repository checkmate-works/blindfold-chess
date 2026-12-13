import { validateFen, validateMoveSequence } from '@blindfold-chess/features/chess-core';
import {
  POSITION_DESCRIPTION_MAX_LENGTH,
  POSITION_TITLE_MAX_LENGTH,
  PUZZLE_NOTE_MAX_LENGTH,
} from '@blindfold-chess/features/position-draft';
import { MAX_SOLUTION_MOVES } from '@blindfold-chess/features/puzzle';

import type { PuzzleSolutionMove } from '@/lib/db/schema/positions';
import { UUID_RE } from '@/lib/validations/uuid';

/**
 * Re-exported from the shared position-draft limits so publishing and draft
 * saving enforce one value: a draft never holds a note that saves but cannot
 * be published.
 */
export { PUZZLE_NOTE_MAX_LENGTH };

export type PositionMutationData = {
  fen: string;
  title: string;
  description?: string | null;
  userId: string;
};

export type PuzzleMutationData = PositionMutationData & {
  solutionMoves: PuzzleSolutionMove[];
};

/**
 * Validate position mutation data before persisting.
 *
 * @returns An error message string if validation fails, or `null` if valid.
 */
export function validatePositionMutationData(data: PositionMutationData): string | null {
  if (!data.fen || !data.fen.trim()) {
    return 'FEN is required';
  }

  if (!validateFen(data.fen.trim())) {
    return 'Invalid FEN — must be a legal chess position';
  }

  if (!data.title || !data.title.trim()) {
    return 'Title is required';
  }

  // The length limits are the ones draft saving enforces too, so a draft
  // never holds content that saves but cannot be published. Without the
  // title check a title over the `varchar(255)` column failed in the
  // database instead of being reported to the author.
  if (data.title.trim().length > POSITION_TITLE_MAX_LENGTH) {
    return `Title must be ${POSITION_TITLE_MAX_LENGTH} characters or fewer`;
  }

  if (
    data.description != null &&
    data.description.trim().length > POSITION_DESCRIPTION_MAX_LENGTH
  ) {
    return `Description must be ${POSITION_DESCRIPTION_MAX_LENGTH} characters or fewer`;
  }

  if (!data.userId || !data.userId.trim()) {
    return 'User ID is required';
  }

  if (!UUID_RE.test(data.userId.trim())) {
    return 'User ID must be a valid UUID';
  }

  return null;
}

/**
 * Validate puzzle mutation data before persisting.
 *
 * Extends position validation with solution moves validation.
 *
 * @returns An error message string if validation fails, or `null` if valid.
 */
export function validatePuzzleMutationData(data: PuzzleMutationData): string | null {
  const positionError = validatePositionMutationData(data);
  if (positionError) {
    return positionError;
  }

  if (!data.solutionMoves || data.solutionMoves.length === 0) {
    return 'Solution is required';
  }

  if (data.solutionMoves.length > MAX_SOLUTION_MOVES) {
    return `Solution must be ${MAX_SOLUTION_MOVES} moves or fewer`;
  }

  const sanTokens = data.solutionMoves.map((m) => m.san);
  const result = validateMoveSequence(data.fen.trim(), sanTokens);

  if (!result.valid) {
    return result.error ?? 'Invalid move sequence for this position';
  }

  for (const move of data.solutionMoves) {
    if (move.note != null && move.note.length > PUZZLE_NOTE_MAX_LENGTH) {
      return `Each note must be ${PUZZLE_NOTE_MAX_LENGTH} characters or fewer`;
    }
  }

  return null;
}

/**
 * Normalize a raw per-move input array for persistence.
 *
 * Trims each note; empty / whitespace-only notes become `null`. Returns the
 * always-canonical `PuzzleSolutionMove[]` shape (every element carries a
 * `note` field, `null` when absent) to match the JSONB column shape.
 */
export function normalizePuzzleMoves(
  rawMoves: Array<{ san: string; note?: string | null }>
): PuzzleSolutionMove[] {
  return rawMoves.map((m) => {
    // `note?: string | null` accepts both `undefined` (key omitted by the
    // caller) and `null` (explicit-no-note). `apps/web/tsconfig.json` does
    // not enable `exactOptionalPropertyTypes`, so the `?` modifier in the
    // parameter type already admits `undefined` alongside `null`; the
    // `== null` check collapses both to the canonical `note: null` output.
    if (m.note == null) return { san: m.san, note: null };
    const trimmed = m.note.trim();
    return { san: m.san, note: trimmed.length === 0 ? null : trimmed };
  });
}
