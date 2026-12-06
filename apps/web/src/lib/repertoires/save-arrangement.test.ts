import { beforeEach, describe, expect, it, vi } from 'vitest';

import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';

import type { ArrangementItem } from './line-order';
import { assertRepertoireOwner } from './queries';

/** Result sets the two reads resolve with, in call order: lines, then chapters. */
const selectResults: unknown[][] = [];
/** Every write the transaction issued, by kind. */
const writes: string[] = [];
let transactionCount = 0;

vi.mock('@/lib/auth');

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('./queries', () => ({
  assertRepertoireOwner: vi.fn(async () => null),
}));

vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => Promise.resolve(selectResults.shift() ?? []) }),
    }),
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      transactionCount += 1;
      return fn({
        insert: () => ({
          values: () => ({
            returning: () => {
              writes.push('insert');
              return Promise.resolve([{ id: 'chapter-new' }]);
            },
          }),
        }),
        update: () => ({
          set: () => ({
            where: () => {
              writes.push('update');
              return Promise.resolve();
            },
          }),
        }),
        delete: () => ({
          where: () => {
            writes.push('delete');
            return Promise.resolve();
          },
        }),
      });
    },
  },
  chessOpenings: {},
  repertoireAnnotations: {},
  repertoireChapters: {},
  repertoireLines: {},
  repertoireOpenings: {},
  repertoires: {},
}));

const VIEWER_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const REPERTOIRE_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const CHAPTER_ID = 'cccccccc-cccc-cccc-cccc-cccccccccccc';

const { saveRepertoireArrangement } = await import('./mutations');

function save(items: ArrangementItem[]) {
  return saveRepertoireArrangement({ repertoireId: REPERTOIRE_ID, viewerId: VIEWER_ID, items });
}

describe('saveRepertoireArrangement and the current terms', () => {
  beforeEach(() => {
    writes.length = 0;
    transactionCount = 0;
    // A course with lines 1 and 2, and one chapter named "Main".
    selectResults.length = 0;
    selectResults.push([{ lineNo: 1 }, { lineNo: 2 }], [{ id: CHAPTER_ID, name: 'Main' }]);
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValue({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
  });

  it('lets a member who has not accepted the current terms move and reorder lines', async () => {
    const result = await save([
      { kind: 'chapter', key: CHAPTER_ID, name: 'Main' },
      { kind: 'line', lineNo: 2 },
      { kind: 'unfiled' },
      { kind: 'line', lineNo: 1 },
    ]);

    expect(result).toEqual({ ok: true });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expect(transactionCount).toBe(1);
    expect(writes).toContain('update');
  });

  it('lets a member who has not accepted the current terms delete a chapter', async () => {
    const result = await save([
      { kind: 'unfiled' },
      { kind: 'line', lineNo: 1 },
      { kind: 'line', lineNo: 2 },
    ]);

    expect(result).toEqual({ ok: true });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
    expect(writes).toContain('delete');
  });

  it.each([
    [
      'create a chapter',
      [
        { kind: 'chapter', key: CHAPTER_ID, name: 'Main' },
        { kind: 'line', lineNo: 1 },
        { kind: 'chapter', key: 'new:1', name: 'Sidelines' },
        { kind: 'line', lineNo: 2 },
      ],
    ],
    [
      'rename a chapter',
      [
        { kind: 'chapter', key: CHAPTER_ID, name: 'Renamed' },
        { kind: 'line', lineNo: 1 },
        { kind: 'line', lineNo: 2 },
      ],
    ],
  ] as const)(
    'does not let a member who has not accepted the current terms %s, and writes nothing',
    async (_name, items) => {
      const result = await save([...items] as ArrangementItem[]);

      expect(result).toEqual({ ok: false, error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
      expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(VIEWER_ID);
      expect(transactionCount).toBe(0);
      expect(writes).toEqual([]);
    }
  );

  it('creates a chapter for a member who has accepted the current terms', async () => {
    vi.mocked(requireCurrentTermsAcceptance).mockResolvedValue(null);

    const result = await save([
      { kind: 'chapter', key: 'new:1', name: 'Sidelines' },
      { kind: 'line', lineNo: 1 },
      { kind: 'line', lineNo: 2 },
    ]);

    expect(result).toEqual({ ok: true });
    expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(VIEWER_ID);
    expect(assertRepertoireOwner).toHaveBeenCalledWith(REPERTOIRE_ID, VIEWER_ID);
    expect(writes[0]).toBe('insert');
  });
});
