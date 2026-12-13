import { STARTING_FEN } from '@blindfold-chess/features/chess-core/fen';
import { describe, expect, it } from 'vitest';

import type { PuzzleSolutionMove } from '@/lib/db/schema/positions';

import {
  PUZZLE_NOTE_MAX_LENGTH,
  normalizePuzzleMoves,
  validatePositionMutationData,
  validatePuzzleMutationData,
} from './validation';

const USER_ID = '00000000-0000-4000-8000-000000000001';

function buildData(overrides: Partial<Parameters<typeof validatePuzzleMutationData>[0]> = {}) {
  const defaults: Parameters<typeof validatePuzzleMutationData>[0] = {
    fen: STARTING_FEN,
    title: 'Sample puzzle',
    description: null,
    userId: USER_ID,
    solutionMoves: [
      { san: 'e4', note: null },
      { san: 'e5', note: null },
    ],
  };
  return { ...defaults, ...overrides };
}

describe('validatePuzzleMutationData', () => {
  it('returns null for a valid puzzle with per-move notes', () => {
    const err = validatePuzzleMutationData(
      buildData({
        solutionMoves: [
          { san: 'e4', note: 'kickoff' },
          { san: 'e5', note: null },
        ],
      })
    );
    expect(err).toBeNull();
  });

  it('returns "Solution is required" when solutionMoves is empty', () => {
    const err = validatePuzzleMutationData(buildData({ solutionMoves: [] }));
    expect(err).toBe('Solution is required');
  });

  it('returns an error when any note exceeds the max length', () => {
    const tooLong = 'x'.repeat(PUZZLE_NOTE_MAX_LENGTH + 1);
    const err = validatePuzzleMutationData(
      buildData({ solutionMoves: [{ san: 'e4', note: tooLong }] })
    );
    expect(err).toBe(`Each note must be ${PUZZLE_NOTE_MAX_LENGTH} characters or fewer`);
  });

  it('accepts a note exactly at the max length', () => {
    const exact = 'x'.repeat(PUZZLE_NOTE_MAX_LENGTH);
    const err = validatePuzzleMutationData(
      buildData({ solutionMoves: [{ san: 'e4', note: exact }] })
    );
    expect(err).toBeNull();
  });

  it('accepts a solution with every note set to null', () => {
    const err = validatePuzzleMutationData(
      buildData({
        solutionMoves: [
          { san: 'e4', note: null },
          { san: 'e5', note: null },
          { san: 'Nf3', note: null },
        ],
      })
    );
    expect(err).toBeNull();
  });
});

describe('validatePositionMutationData length limits', () => {
  const base = { fen: STARTING_FEN, title: 'Sample', description: null, userId: USER_ID };

  it('accepts a title of exactly 255 characters', () => {
    expect(validatePositionMutationData({ ...base, title: 'x'.repeat(255) })).toBeNull();
  });

  it('rejects a title over 255 characters instead of letting the column reject it', () => {
    expect(validatePositionMutationData({ ...base, title: 'x'.repeat(256) })).toBe(
      'Title must be 255 characters or fewer'
    );
  });

  it('counts the title after trimming, as it is stored', () => {
    expect(validatePositionMutationData({ ...base, title: `  ${'x'.repeat(255)}  ` })).toBeNull();
  });

  it('accepts a description of exactly 5000 characters', () => {
    expect(validatePositionMutationData({ ...base, description: 'x'.repeat(5000) })).toBeNull();
  });

  it('rejects a description over 5000 characters', () => {
    expect(validatePositionMutationData({ ...base, description: 'x'.repeat(5001) })).toBe(
      'Description must be 5000 characters or fewer'
    );
  });
});

describe('validatePuzzleMutationData solution length', () => {
  it('rejects a solution of more than 20 moves', () => {
    const shuffle = ['Nf3', 'Nf6', 'Ng1', 'Ng8'];
    const moves = Array.from({ length: 21 }, (_, i) => ({ san: shuffle[i % 4], note: null }));
    expect(validatePuzzleMutationData(buildData({ solutionMoves: moves }))).toBe(
      'Solution must be 20 moves or fewer'
    );
  });
});

describe('normalizePuzzleMoves', () => {
  it('returns [] for [] input', () => {
    expect(normalizePuzzleMoves([])).toEqual([]);
  });

  it('collapses empty-string notes to null', () => {
    const result: PuzzleSolutionMove[] = normalizePuzzleMoves([
      { san: 'e4', note: '' },
      { san: 'e5', note: 'keep' },
    ]);
    expect(result).toEqual([
      { san: 'e4', note: null },
      { san: 'e5', note: 'keep' },
    ]);
  });

  it('collapses whitespace-only notes to null', () => {
    expect(normalizePuzzleMoves([{ san: 'e4', note: '   ' }])).toEqual([{ san: 'e4', note: null }]);
  });

  it('trims edges of non-empty notes and preserves san', () => {
    expect(
      normalizePuzzleMoves([
        { san: 'e4', note: '  kept  ' },
        { san: 'e5', note: null },
        { san: 'Nf3', note: undefined },
      ])
    ).toEqual([
      { san: 'e4', note: 'kept' },
      { san: 'e5', note: null },
      { san: 'Nf3', note: null },
    ]);
  });
});
