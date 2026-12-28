import { positionDraftPayloadKey } from '@blindfold-chess/features/position-draft';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticateAndGuard as mockAuthenticateAndGuard } from '@/lib/__mocks__/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

const mockSave = vi.fn();
const mockHandleServerActionError = vi.fn();

vi.mock('@/lib/auth');
vi.mock('@/lib/security/rate-limit');
vi.mock('@/lib/position-drafts/store', () => ({
  savePositionDraftForUser: (...args: unknown[]) => mockSave(...args),
}));
vi.mock('@/lib/server-action-error', () => ({
  handleServerActionError: (...args: unknown[]) => mockHandleServerActionError(...args),
}));

const USER_ID = '00000000-0000-4000-8000-000000000001';
const DRAFT_ID = '00000000-0000-4000-8000-0000000000d1';
const PAYLOAD = {
  version: 1 as const,
  fen: '8/8/8/8/8/8/8/K6k w - - 0 1',
  title: 't',
  description: '',
  themeIds: [],
  chunkIds: [],
  forkedFromId: null,
  solution: [],
};

// Loaded once at module scope: the `vi.mock` calls above are hoisted over
// this, and importing inside a test would charge the graph's load time to
// that test's timeout.
const { savePositionDraft } = await import('./savePositionDraft');

describe('savePositionDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: USER_ID } });
  });

  it('saves on top of the base revision and returns the new one', async () => {
    mockSave.mockResolvedValue({ ok: true, revision: 4, updatedAt: new Date() });

    const result = await savePositionDraft({ id: DRAFT_ID, baseRevision: 3, payload: PAYLOAD });

    expect(mockAuthenticateAndGuard).toHaveBeenCalledWith(RATE_LIMITS.savePositionDraft);
    expect(mockSave).toHaveBeenCalledWith(USER_ID, DRAFT_ID, { baseRevision: 3, payload: PAYLOAD });
    expect(result).toEqual({ success: true, revision: 4 });
  });

  it('answers a conflict with the current revision and time only, not the payload', async () => {
    mockSave.mockResolvedValue({
      ok: false,
      error: 'draftConflict',
      current: {
        id: DRAFT_ID,
        kind: 'memory',
        revision: 5,
        payloadVersion: 1,
        payload: { secret: 'server copy' },
        updatedAt: new Date('2026-12-01T10:00:00.123Z'),
      },
    });

    const result = await savePositionDraft({ id: DRAFT_ID, baseRevision: 3, payload: PAYLOAD });

    expect(result).toEqual({
      error: 'draftConflict',
      currentRevision: 5,
      currentUpdatedAt: '2026-12-01T10:00:00.123Z',
    });
  });

  describe('when the answer to an earlier save was lost', () => {
    const conflictWith = (payload: unknown) => ({
      ok: false,
      error: 'draftConflict',
      current: {
        id: DRAFT_ID,
        kind: 'memory',
        revision: 4,
        payloadVersion: 1,
        payload,
        updatedAt: new Date('2026-12-01T10:00:00.123Z'),
      },
    });

    it('takes the same content sent again for saved', async () => {
      mockSave.mockResolvedValue(conflictWith(PAYLOAD));

      expect(await savePositionDraft({ id: DRAFT_ID, baseRevision: 3, payload: PAYLOAD })).toEqual({
        success: true,
        revision: 4,
      });
      expect(mockSave).toHaveBeenCalledTimes(1);
    });

    it('saves newer content on top of what that save stored', async () => {
      mockSave
        .mockResolvedValueOnce(conflictWith(PAYLOAD))
        .mockResolvedValueOnce({ ok: true, revision: 5, updatedAt: new Date() });
      const newer = { ...PAYLOAD, title: 'newer' };

      const result = await savePositionDraft({
        id: DRAFT_ID,
        baseRevision: 3,
        payload: newer,
        unansweredKeys: [positionDraftPayloadKey(PAYLOAD)],
      });

      expect(result).toEqual({ success: true, revision: 5 });
      expect(mockSave).toHaveBeenLastCalledWith(USER_ID, DRAFT_ID, {
        baseRevision: 4,
        payload: newer,
      });
    });

    it('still answers a conflict when another device has saved since', async () => {
      mockSave.mockResolvedValue(conflictWith({ ...PAYLOAD, title: 'from the phone' }));

      const result = await savePositionDraft({
        id: DRAFT_ID,
        baseRevision: 3,
        payload: { ...PAYLOAD, title: 'newer' },
        unansweredKeys: [positionDraftPayloadKey(PAYLOAD)],
      });

      expect(result).toMatchObject({ error: 'draftConflict', currentRevision: 4 });
      expect(mockSave).toHaveBeenCalledTimes(1);
    });
  });

  it('passes other store errors through', async () => {
    mockSave.mockResolvedValue({ ok: false, error: 'notFound' });

    expect(await savePositionDraft({ id: DRAFT_ID, baseRevision: 3, payload: PAYLOAD })).toEqual({
      error: 'notFound',
    });
  });

  it('returns the guard error without touching the store', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });

    expect(await savePositionDraft({ id: DRAFT_ID, baseRevision: 3, payload: PAYLOAD })).toEqual({
      error: 'signInRequired',
    });
    expect(mockSave).not.toHaveBeenCalled();
  });

  it('reports a thrown error through handleServerActionError', async () => {
    const boom = new Error('db down');
    mockSave.mockRejectedValue(boom);
    mockHandleServerActionError.mockReturnValue({ success: false, error: 'unexpected_error' });

    await savePositionDraft({ id: DRAFT_ID, baseRevision: 3, payload: PAYLOAD });

    expect(mockHandleServerActionError).toHaveBeenCalledWith(boom, '[savePositionDraft]');
  });
});
