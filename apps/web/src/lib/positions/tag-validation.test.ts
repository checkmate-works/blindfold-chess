import { POSITION_DRAFT_MAX_TAG_IDS } from '@blindfold-chess/features/position-draft';
import { describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import { filterLiveTagIds, validateAndDedupeTagIds } from './tag-validation';

const mockThemeWhere = vi.fn();
const mockChunkWhere = vi.fn();

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: (table: { __name: string }) => ({
        where: () => (table.__name === 'glossary_terms' ? mockThemeWhere() : mockChunkWhere()),
      }),
    }),
  },
  glossaryTerms: { __name: 'glossary_terms', id: 'id', isTheme: 'is_theme' },
  chunks: { __name: 'chunks', id: 'id', deletedAt: 'deleted_at' },
}));

describe('validateAndDedupeTagIds', () => {
  it('returns ok with both undefined when no input is passed', async () => {
    const result = await validateAndDedupeTagIds({});
    expect(result).toEqual({ ok: true, deduped: { themeIds: undefined, chunkIds: undefined } });
    expect(mockThemeWhere).not.toHaveBeenCalled();
    expect(mockChunkWhere).not.toHaveBeenCalled();
  });

  it('preserves explicit empty arrays without hitting the DB', async () => {
    const result = await validateAndDedupeTagIds({ themeIds: [], chunkIds: [] });
    expect(result).toEqual({ ok: true, deduped: { themeIds: [], chunkIds: [] } });
    expect(mockThemeWhere).not.toHaveBeenCalled();
    expect(mockChunkWhere).not.toHaveBeenCalled();
  });

  it('dedupes theme IDs before querying', async () => {
    mockThemeWhere.mockResolvedValue([{ id: 'a' }, { id: 'b' }]);
    const result = await validateAndDedupeTagIds({ themeIds: ['a', 'b', 'a', 'b'] });
    expect(result).toEqual({
      ok: true,
      deduped: { themeIds: ['a', 'b'], chunkIds: undefined },
    });
    expect(mockThemeWhere).toHaveBeenCalledTimes(1);
  });

  it('dedupes chunk IDs before querying', async () => {
    mockChunkWhere.mockResolvedValue([{ id: 'x' }, { id: 'y' }]);
    const result = await validateAndDedupeTagIds({ chunkIds: ['x', 'y', 'x'] });
    expect(result).toEqual({
      ok: true,
      deduped: { themeIds: undefined, chunkIds: ['x', 'y'] },
    });
    expect(mockChunkWhere).toHaveBeenCalledTimes(1);
  });

  it.each(['themeIds', 'chunkIds'] as const)(
    'refuses more %s than a problem may carry, before querying',
    async (kind) => {
      const ids = Array.from({ length: POSITION_DRAFT_MAX_TAG_IDS + 1 }, (_, n) => `id-${n}`);
      const answerAll = async () => ids.map((id) => ({ id }));
      mockThemeWhere.mockImplementation(answerAll);
      mockChunkWhere.mockImplementation(answerAll);

      expect(await validateAndDedupeTagIds({ [kind]: ids })).toEqual({
        ok: false,
        error: 'tooManyTags',
      });
      expect(mockThemeWhere).not.toHaveBeenCalled();
      expect(mockChunkWhere).not.toHaveBeenCalled();
    }
  );

  it('counts an id sent twice once', async () => {
    const ids = Array.from({ length: POSITION_DRAFT_MAX_TAG_IDS }, (_, n) => `id-${n}`);
    mockThemeWhere.mockResolvedValue(ids.map((id) => ({ id })));

    expect((await validateAndDedupeTagIds({ themeIds: [...ids, ids[0]] })).ok).toBe(true);
  });

  it('returns invalidTheme when the DB returns fewer theme rows than requested', async () => {
    mockThemeWhere.mockResolvedValue([{ id: 'a' }]); // only 1 of 2 IDs matched
    const result = await validateAndDedupeTagIds({ themeIds: ['a', 'nonexistent'] });
    expect(result).toEqual({ ok: false, error: 'invalidTheme' });
  });

  it('returns invalidChunk when the DB returns fewer chunk rows than requested', async () => {
    mockChunkWhere.mockResolvedValue([{ id: 'x' }]); // only 1 of 2 IDs matched
    const result = await validateAndDedupeTagIds({ chunkIds: ['x', 'soft-deleted'] });
    expect(result).toEqual({ ok: false, error: 'invalidChunk' });
  });

  it('checks themes before chunks (short-circuits chunk query on theme failure)', async () => {
    mockThemeWhere.mockResolvedValue([]); // 0 returned for 1 requested → invalidTheme
    const result = await validateAndDedupeTagIds({ themeIds: ['a'], chunkIds: ['x'] });
    expect(result).toEqual({ ok: false, error: 'invalidTheme' });
    expect(mockChunkWhere).not.toHaveBeenCalled();
  });

  it('passes both validations when all IDs match', async () => {
    mockThemeWhere.mockResolvedValue([{ id: 't1' }, { id: 't2' }]);
    mockChunkWhere.mockResolvedValue([{ id: 'c1' }]);
    const result = await validateAndDedupeTagIds({
      themeIds: ['t1', 't2'],
      chunkIds: ['c1'],
    });
    expect(result).toEqual({
      ok: true,
      deduped: { themeIds: ['t1', 't2'], chunkIds: ['c1'] },
    });
  });
});

describe('filterLiveTagIds', () => {
  const T1 = '11111111-1111-4111-8111-111111111111';
  const T2 = '22222222-2222-4222-8222-222222222222';
  const C1 = '33333333-3333-4333-8333-333333333333';
  const C2 = '44444444-4444-4444-8444-444444444444';

  it('keeps only live ids, in input order, without duplicates', async () => {
    mockThemeWhere.mockResolvedValue([{ id: T1 }, { id: T2 }]);
    mockChunkWhere.mockResolvedValue([{ id: C2 }]);
    const result = await filterLiveTagIds({ themeIds: [T2, T1, T2], chunkIds: [C1, C2] });
    expect(result).toEqual({ themeIds: [T2, T1], chunkIds: [C2] });
  });

  it('drops ids that are not UUIDs without querying them', async () => {
    const result = await filterLiveTagIds({ themeIds: ['not-a-uuid'], chunkIds: ['x'] });
    expect(result).toEqual({ themeIds: [], chunkIds: [] });
    expect(mockThemeWhere).not.toHaveBeenCalled();
    expect(mockChunkWhere).not.toHaveBeenCalled();
  });

  it('does not query for empty lists', async () => {
    const result = await filterLiveTagIds({ themeIds: [], chunkIds: [] });
    expect(result).toEqual({ themeIds: [], chunkIds: [] });
    expect(mockThemeWhere).not.toHaveBeenCalled();
    expect(mockChunkWhere).not.toHaveBeenCalled();
  });
});
