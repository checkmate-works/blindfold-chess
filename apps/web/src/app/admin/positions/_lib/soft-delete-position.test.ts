import { revalidateTag } from 'next/cache';

import { beforeEach, describe, expect, it, vi } from 'vitest';

import { DAILY_PUZZLE_CACHE_TAG } from '@/lib/cache-tags';
import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { getUserMock as mockGetUser } from '@/lib/supabase/__mocks__/server';

import { deleteProblem } from '../_actions/deleteProblem';
import { deletePosition } from '../memory/_actions/deletePosition';
import { deletePuzzle } from '../puzzle/_actions/deletePuzzle';

const mockSelectFromWhere = vi.fn();
const mockUpdateSetWhere = vi.fn();
const mockInsertValues = vi.fn();
const mockTransaction = vi.fn();

vi.mock('@/lib/supabase/server');

vi.mock('@/lib/glossary/position-term-slugs', () => ({
  listTermSlugsOfPosition: async () => [],
}));

vi.mock('@/lib/security/client-ip');

vi.mock('@/lib/db', async () => {
  const { adminModerationDbMock } =
    await import('@/lib/db/__test-support__/admin-moderation-db-mock');

  return {
    ...adminModerationDbMock(() => ({
      selectFromWhere: mockSelectFromWhere,
      updateWhere: mockUpdateSetWhere,
      insertValues: mockInsertValues,
      transaction: mockTransaction,
    })),
    positions: {
      ...(await actualDbSchema()),
      id: 'id',
      userId: 'user_id',
      type: 'type',
      fen: 'fen',
      title: 'title',
      deletedAt: 'deleted_at',
    },
  };
});

const problemId = 'pos-00000000-0000-0000-0000-000000000001';

/** Queues the role lookup, then the problem lookup (`null`: no such problem). */
function setupAdmin(type: 'puzzle' | 'memory' | null) {
  mockSelectFromWhere
    .mockReturnValueOnce([{ role: 'admin' }])
    .mockReturnValueOnce(
      type === null ? [] : [{ id: problemId, userId: 'author', type, fen: 'fen', title: 'title' }]
    );
}

beforeEach(() => {
  mockGetUser.mockResolvedValue({ data: { user: { id: 'admin' } } });
});

describe('the Daily Puzzle card after an admin deletes a problem', () => {
  it.each([
    ['the puzzle list', () => deletePuzzle(problemId)],
    ['the flagged-content queue', () => deleteProblem(problemId, 'Slur in the title')],
  ])('is picked again for a puzzle deleted from %s', async (_label, remove) => {
    setupAdmin('puzzle');

    expect(await remove()).toEqual({ success: true });
    expect(revalidateTag).toHaveBeenCalledWith(DAILY_PUZZLE_CACHE_TAG, { expire: 0 });
  });

  it.each([
    ['its list', () => deletePosition(problemId)],
    ['the flagged-content queue', () => deleteProblem(problemId, 'Slur in the title')],
  ])('is left alone by a position-memory problem deleted from %s', async (_label, remove) => {
    setupAdmin('memory');

    expect(await remove()).toEqual({ success: true });
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([
    ['the puzzle list', () => deletePuzzle(problemId)],
    ['the flagged-content queue', () => deleteProblem(problemId, 'Slur in the title')],
  ])('is left alone when %s deletes nothing', async (_label, remove) => {
    setupAdmin(null);

    expect(await remove()).toEqual({ error: 'Position not found' });
    expect(mockTransaction).not.toHaveBeenCalled();
    expect(revalidateTag).not.toHaveBeenCalled();
  });
});
