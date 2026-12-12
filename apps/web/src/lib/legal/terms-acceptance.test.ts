import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

import { CURRENT_TERMS_VERSION, TERMS_ACCEPTANCE_REQUIRED_ERROR } from './terms';

const mockSelectLimit = vi.fn();
const mockInsertValues = vi.fn();
const mockOnConflictDoNothing = vi.fn(async () => undefined);
const mockTxInsert = vi.fn();

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: {
    select: () => ({
      from: () => ({
        where: () => ({
          limit: () => mockSelectLimit(),
        }),
      }),
    }),
    insert: () => ({
      values: (values: unknown) => {
        mockInsertValues(values);
        return { onConflictDoNothing: mockOnConflictDoNothing };
      },
    }),
  },
}));

const {
  hasAcceptedCurrentTerms,
  recordDeemedTermsAcceptance,
  recordTermsAcceptance,
  requireCurrentTermsAcceptance,
} = await import('./terms-acceptance');

beforeEach(() => {
  vi.clearAllMocks();
});

describe('hasAcceptedCurrentTerms', () => {
  it('is true when a row for the current version exists', async () => {
    mockSelectLimit.mockResolvedValue([{ id: 'row' }]);
    await expect(hasAcceptedCurrentTerms('user-1')).resolves.toBe(true);
  });

  it('is false when the member has no row for the current version', async () => {
    mockSelectLimit.mockResolvedValue([]);
    await expect(hasAcceptedCurrentTerms('user-1')).resolves.toBe(false);
  });
});

describe('recordTermsAcceptance', () => {
  it('records the current version the member was shown, ignoring a repeat', async () => {
    await expect(recordTermsAcceptance('user-1', CURRENT_TERMS_VERSION, 'web')).resolves.toBe(
      'recorded'
    );
    expect(mockInsertValues).toHaveBeenCalledWith({
      userId: 'user-1',
      termsVersion: CURRENT_TERMS_VERSION,
      platform: 'web',
      method: 'explicit',
    });
    expect(mockOnConflictDoNothing).toHaveBeenCalled();
  });

  it.each([['2000-01-01'], [undefined], [null], [20261206], ['']])(
    'writes nothing when the shown version %j is not the current one',
    async (shown) => {
      await expect(recordTermsAcceptance('user-1', shown, 'ios')).resolves.toBe('versionMismatch');
      expect(mockInsertValues).not.toHaveBeenCalled();
    }
  );

  it("writes inside the caller's transaction when one is passed", async () => {
    const txValues = vi.fn(() => ({ onConflictDoNothing: async () => undefined }));
    mockTxInsert.mockReturnValue({ values: txValues });
    const tx = { insert: mockTxInsert } as unknown as Parameters<typeof recordTermsAcceptance>[3];

    await expect(recordTermsAcceptance('user-1', CURRENT_TERMS_VERSION, null, tx)).resolves.toBe(
      'recorded'
    );
    expect(txValues).toHaveBeenCalledWith({
      userId: 'user-1',
      termsVersion: CURRENT_TERMS_VERSION,
      platform: null,
      method: 'explicit',
    });
    expect(mockInsertValues).not.toHaveBeenCalled();
  });
});

describe('recordDeemedTermsAcceptance', () => {
  it('records the current version as deemed, ignoring a repeat', async () => {
    await recordDeemedTermsAcceptance('user-1', 'ios');
    expect(mockInsertValues).toHaveBeenCalledWith({
      userId: 'user-1',
      termsVersion: CURRENT_TERMS_VERSION,
      platform: 'ios',
      method: 'deemed',
    });
    expect(mockOnConflictDoNothing).toHaveBeenCalled();
  });
});

describe('requireCurrentTermsAcceptance', () => {
  it('lets a member who accepted the current terms through', async () => {
    mockSelectLimit.mockResolvedValue([{ id: 'row' }]);
    await expect(requireCurrentTermsAcceptance('user-1')).resolves.toBeNull();
  });

  it('refuses a member who has not accepted the current terms', async () => {
    mockSelectLimit.mockResolvedValue([]);
    await expect(requireCurrentTermsAcceptance('user-1')).resolves.toEqual({
      error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
    });
  });
});
