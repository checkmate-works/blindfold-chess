import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import type { DbTx } from '@/lib/db/types';

import { replacePuzzleSolution } from './puzzle-solution-writes';

vi.mock('@/lib/db', async () => ({ ...(await actualDbSchema()), db: {} }));

const PUZZLE_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
const OLD = [{ san: 'Nf3', note: null }];
const NEW = [{ san: 'Nc3', note: 'develops' }];

/** The statements run on the transaction, in order. */
const statements: string[] = [];
const insertValues = vi.fn();
let storedRows: { solutionMoves: unknown }[] = [];

const tx = {
  select: () => ({
    from: () => ({
      where: async () => {
        statements.push('select');
        return storedRows;
      },
    }),
  }),
  delete: () => ({
    where: async () => {
      statements.push('delete');
    },
  }),
  insert: () => ({
    values: async (values: unknown) => {
      statements.push('insert');
      insertValues(values);
    },
  }),
} as unknown as DbTx;

beforeEach(() => {
  statements.length = 0;
  insertValues.mockReset();
  storedRows = [{ solutionMoves: OLD }];
});

describe('replacePuzzleSolution', () => {
  it('reads the old solution before replacing it, and returns the change', async () => {
    const changes = await replacePuzzleSolution(tx, PUZZLE_ID, NEW);

    expect(statements).toEqual(['select', 'delete', 'insert']);
    expect(insertValues).toHaveBeenCalledExactlyOnceWith({
      positionId: PUZZLE_ID,
      solutionMoves: NEW,
    });
    expect(changes).toEqual({ solutionMoves: { from: [OLD], to: [NEW] } });
  });

  it('returns no change when the solution is the same', async () => {
    storedRows = [{ solutionMoves: NEW }];

    expect(await replacePuzzleSolution(tx, PUZZLE_ID, NEW)).toBeUndefined();
  });

  it('records every stored line of a puzzle that had alternative solutions', async () => {
    storedRows = [{ solutionMoves: OLD }, { solutionMoves: NEW }];

    expect(await replacePuzzleSolution(tx, PUZZLE_ID, NEW)).toEqual({
      solutionMoves: { from: [OLD, NEW], to: [NEW] },
    });
  });
});
