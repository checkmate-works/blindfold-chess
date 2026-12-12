import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateAndGuard as mockAuthenticateAndGuard,
  userHasProfile as mockUserHasProfile,
} from '@/lib/__mocks__/auth';
import { countRows } from '@/lib/db/list-query';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';

import { assertRepertoireOwner } from './queries';
import type { RepertoireImportInput } from './validation';

const mockValidateRepertoireImport = vi.fn();
const mockTxInsertReturning = vi.fn();
/** Rows the plain `db.select(...).limit()` chain resolves with. */
const mockSelectRows = vi.fn((): unknown[] => []);
/** Values passed to `db.update(...).set()`. */
const mockUpdateSet = vi.fn();
/** Outcome of each `db.transaction` call, as drizzle would settle it. */
const transactionOutcomes: Array<'committed' | 'rolledBack'> = [];

vi.mock('@/lib/auth');

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('./validation', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./validation')>();
  return {
    ...actual,
    validateRepertoireImport: (...args: unknown[]) => mockValidateRepertoireImport(...args),
  };
});

vi.mock('./queries', () => ({
  assertRepertoireOwner: vi.fn(),
}));

vi.mock('@/lib/db/list-query', () => ({
  countRows: vi.fn(),
}));

vi.mock('@/lib/db', () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => ({ limit: () => Promise.resolve(mockSelectRows()) }) }),
    }),
    update: () => ({
      set: (values: unknown) => ({
        where: () => {
          mockUpdateSet(values);
          return Promise.resolve();
        },
      }),
    }),
    // Settles like drizzle: the transaction commits whenever the callback
    // resolves — whatever it resolves with — and rolls back only on a throw.
    transaction: async (fn: (tx: unknown) => Promise<unknown>) => {
      try {
        const value = await fn({
          insert: () => ({
            values: () => ({ returning: () => mockTxInsertReturning() }),
          }),
        });
        transactionOutcomes.push('committed');
        return value;
      } catch (error) {
        transactionOutcomes.push('rolledBack');
        throw error;
      }
    },
  },
  chessOpenings: {},
  repertoireAnnotations: {},
  repertoireChapters: {},
  repertoireLines: {},
  repertoireOpenings: {},
  repertoires: {},
}));

const TEST_USER_ID = 'user-00000000-0000-0000-0000-000000000001';

const baseInput: RepertoireImportInput = {
  name: 'Italian Game',
  side: 'white',
  phase: 'opening',
  pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4',
};

describe('createRepertoireEntry', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
    mockValidateRepertoireImport.mockReturnValue({ ok: false, error: 'invalidPgn' });
  });

  it('propagates signInRequired from the guard', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });

    const { createRepertoireEntry } = await import('./mutations');
    const result = await createRepertoireEntry(baseInput);

    expect(result).toEqual({ error: 'signInRequired' });
    expect(mockValidateRepertoireImport).not.toHaveBeenCalled();
  });

  it('rejects a provisional author with profileRequired before the course lands', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);

    const { createRepertoireEntry } = await import('./mutations');
    const result = await createRepertoireEntry(baseInput);

    // A course is listed publicly under its author's name, so it must not be
    // written by a user with no profile row to name them. The rejection lands
    // before validation, so nothing about the import is even parsed.
    expect(result).toEqual({ error: 'profileRequired' });
    expect(mockValidateRepertoireImport).not.toHaveBeenCalled();
    expect(mockTxInsertReturning).not.toHaveBeenCalled();
  });

  describe('with a valid import', () => {
    beforeEach(() => {
      transactionOutcomes.length = 0;
      mockTxInsertReturning.mockResolvedValue([{ id: 'repertoire-1' }]);
      mockValidateRepertoireImport.mockReturnValue({
        ok: true,
        data: {
          name: 'Italian Game',
          side: 'white',
          phase: 'opening',
          description: '',
          visibility: 'followers_only',
          startingFen: null,
          lines: [{ pgn: '1. e4 e5 2. Nf3 Nc6 3. Bc4', startingFen: null }],
          annotations: [],
        },
      });
    });

    it('commits a restricted-visibility course without any charge', async () => {
      const { createRepertoireEntry } = await import('./mutations');
      const result = await createRepertoireEntry({ ...baseInput, visibility: 'followers_only' });

      expect(result).toEqual({ success: true, id: 'repertoire-1' });
      expect(transactionOutcomes).toEqual(['committed']);
    });
  });

  it('reaches validation once the author has a profile', async () => {
    const { createRepertoireEntry } = await import('./mutations');
    const result = await createRepertoireEntry(baseInput);

    expect(result).toEqual({ error: 'invalidPgn' });
    expect(mockValidateRepertoireImport).toHaveBeenCalledWith(baseInput);
  });
});

describe('terms acceptance', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: TEST_USER_ID } });
  });

  it.each([
    [
      'createRepertoireEntry',
      async () => (await import('./mutations')).createRepertoireEntry(baseInput),
    ],
    [
      'publishRepertoireEntry',
      async () => (await import('./mutations')).publishRepertoireEntry('repertoire-1'),
    ],
    [
      'changeRepertoireVisibility',
      async () =>
        (await import('./mutations')).changeRepertoireVisibility({
          repertoireId: 'repertoire-1',
          target: 'public',
        }),
    ],
  ])(
    '%s refuses a member who has not accepted the current terms and writes nothing',
    async (_name, run) => {
      transactionOutcomes.length = 0;
      vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
        error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
      });

      const result = await run();

      expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
      expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(TEST_USER_ID);
      expect(mockValidateRepertoireImport).not.toHaveBeenCalled();
      expect(assertRepertoireOwner).not.toHaveBeenCalled();
      expect(mockTxInsertReturning).not.toHaveBeenCalled();
      expect(transactionOutcomes).toEqual([]);
    }
  );

  describe('changeRepertoireVisibility', () => {
    beforeEach(() => {
      vi.mocked(requireCurrentTermsAcceptance).mockResolvedValue({
        error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
      });
      mockSelectRows.mockReturnValue([{ status: 'public', publishedAt: new Date(0) }]);
      vi.mocked(countRows).mockResolvedValue(1);
    });

    afterEach(() => {
      vi.mocked(requireCurrentTermsAcceptance).mockReset();
      mockSelectRows.mockReturnValue([]);
      vi.mocked(countRows).mockReset();
    });

    it('lets a member who has not accepted the current terms make a course private', async () => {
      const { changeRepertoireVisibility } = await import('./mutations');
      const result = await changeRepertoireVisibility({
        repertoireId: 'repertoire-1',
        target: 'private',
      });

      expect(result).toEqual({ success: true, status: 'private' });
      expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
      expect(mockUpdateSet).toHaveBeenCalledWith(expect.objectContaining({ status: 'private' }));
    });

    it.each(['public', 'followers_only'] as const)(
      'does not let a member who has not accepted the current terms show a course as %s',
      async (target) => {
        mockSelectRows.mockReturnValue([{ status: 'private', publishedAt: null }]);
        const { changeRepertoireVisibility } = await import('./mutations');
        const result = await changeRepertoireVisibility({ repertoireId: 'repertoire-1', target });

        expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
        expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(TEST_USER_ID);
        expect(mockUpdateSet).not.toHaveBeenCalled();
      }
    );
  });
});
