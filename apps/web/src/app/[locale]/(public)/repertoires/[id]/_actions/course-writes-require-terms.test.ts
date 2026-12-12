import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticateAndGuard as mockAuthenticateAndGuard } from '@/lib/__mocks__/auth';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';

const mockAddRepertoireLine = vi.fn();
const mockUpdateRepertoireDetails = vi.fn();

vi.mock('@/lib/auth');

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/security/rate-limit');

vi.mock('@/lib/repertoires/mutations', () => ({
  addRepertoireLine: (...args: unknown[]) => mockAddRepertoireLine(...args),
  updateRepertoireDetails: (...args: unknown[]) => mockUpdateRepertoireDetails(...args),
}));

const { addLine } = await import('./addLine');
const { updateRepertoire } = await import('./updateRepertoire');

const VIEWER_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const REPERTOIRE_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

const cases = [
  {
    name: 'addLine',
    run: () =>
      addLine({ repertoireId: REPERTOIRE_ID, name: 'Main', chapterId: null, pgn: '1. e4' }),
    write: mockAddRepertoireLine,
    writeResult: { ok: true, lineNo: 3 },
    success: { success: true, lineNo: 3 },
  },
  {
    name: 'updateRepertoire',
    run: () =>
      updateRepertoire({
        repertoireId: REPERTOIRE_ID,
        name: 'Italian',
        side: 'white',
        description: null,
        openingIds: [],
      }),
    write: mockUpdateRepertoireDetails,
    writeResult: { ok: true, name: 'Italian' },
    success: { success: true, name: 'Italian' },
  },
];

describe('repertoire course writes and the current terms', () => {
  beforeEach(() => {
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: VIEWER_ID } });
  });

  it.each(cases)(
    '$name refuses a member who has not accepted the current terms and writes nothing',
    async ({ run, write }) => {
      vi.mocked(requireCurrentTermsAcceptance).mockResolvedValueOnce({
        error: TERMS_ACCEPTANCE_REQUIRED_ERROR,
      });

      const result = await run();

      expect(result).toEqual({ error: TERMS_ACCEPTANCE_REQUIRED_ERROR });
      expect(requireCurrentTermsAcceptance).toHaveBeenCalledWith(VIEWER_ID);
      expect(write).not.toHaveBeenCalled();
    }
  );

  it.each(cases)(
    '$name writes as before once the current terms are accepted',
    async ({ run, write, writeResult, success }) => {
      write.mockResolvedValueOnce(writeResult);

      const result = await run();

      expect(result).toEqual(success);
      expect(write).toHaveBeenCalledTimes(1);
    }
  );

  it.each(cases)('$name asks nothing of the terms when the guard refuses', async ({ run }) => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });

    const result = await run();

    expect(result).toEqual({ error: 'signInRequired' });
    expect(requireCurrentTermsAcceptance).not.toHaveBeenCalled();
  });
});
