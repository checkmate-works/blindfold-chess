import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticateAndGuard as mockAuthenticateAndGuard } from '@/lib/__mocks__/auth';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { requireCurrentTermsAcceptance } from '@/lib/legal/terms-acceptance';

const mockUpdateRepertoireLine = vi.fn();
const mockUpsertAnnotation = vi.fn();

vi.mock('@/lib/auth');

vi.mock('@/lib/legal/terms-acceptance');

vi.mock('@/lib/security/rate-limit');

vi.mock('@/lib/repertoires/mutations', () => ({
  updateRepertoireLine: (...args: unknown[]) => mockUpdateRepertoireLine(...args),
}));

vi.mock('@/lib/repertoires/annotation-mutations', () => ({
  upsertAnnotation: (...args: unknown[]) => mockUpsertAnnotation(...args),
}));

const { updateLine } = await import('./updateLine');
const { saveAnnotation } = await import('./saveAnnotation');

const VIEWER_ID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
const REPERTOIRE_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const SAVED_AT = new Date('2026-12-06T00:00:00Z');

const cases = [
  {
    name: 'updateLine',
    run: () =>
      updateLine({
        repertoireId: REPERTOIRE_ID,
        lineNo: 1,
        name: 'Main',
        chapterId: null,
        pgn: '1. e4',
      }),
    write: mockUpdateRepertoireLine,
    writeResult: { ok: true },
    success: { success: true },
  },
  {
    name: 'saveAnnotation',
    run: () =>
      saveAnnotation({
        repertoireId: REPERTOIRE_ID,
        positionKey: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq -',
        text: 'Controls the centre',
      }),
    write: mockUpsertAnnotation,
    writeResult: { ok: true, text: 'Controls the centre', updatedAt: SAVED_AT },
    success: { success: true, text: 'Controls the centre', updatedAt: SAVED_AT },
  },
];

describe('repertoire line writes and the current terms', () => {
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
