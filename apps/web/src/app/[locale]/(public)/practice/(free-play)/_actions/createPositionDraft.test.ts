import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticateAndGuard as mockAuthenticateAndGuard } from '@/lib/__mocks__/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

const mockCreate = vi.fn();
const mockHandleServerActionError = vi.fn();

vi.mock('@/lib/auth');
vi.mock('@/lib/security/rate-limit');
vi.mock('@/lib/position-drafts/store', () => ({
  createPositionDraftForUser: (...args: unknown[]) => mockCreate(...args),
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
const { createPositionDraft } = await import('./createPositionDraft');

describe('createPositionDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: USER_ID } });
  });

  it('spends the draft-creation rate limit, not the posting one', async () => {
    mockCreate.mockResolvedValue({
      ok: true,
      draft: {
        id: DRAFT_ID,
        kind: 'memory',
        revision: 1,
        payloadVersion: 1,
        payload: PAYLOAD,
        updatedAt: new Date(),
      },
    });

    const result = await createPositionDraft({ id: DRAFT_ID, kind: 'memory', payload: PAYLOAD });

    expect(mockAuthenticateAndGuard).toHaveBeenCalledWith(RATE_LIMITS.createPositionDraft);
    expect(mockCreate).toHaveBeenCalledWith(USER_ID, {
      id: DRAFT_ID,
      kind: 'memory',
      payload: PAYLOAD,
    });
    expect(result).toEqual({ success: true, id: DRAFT_ID, revision: 1 });
  });

  it('returns the guard error without touching the store', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'rateLimited' });

    expect(await createPositionDraft({ id: DRAFT_ID, kind: 'memory', payload: PAYLOAD })).toEqual({
      error: 'rateLimited',
    });
    expect(mockCreate).not.toHaveBeenCalled();
  });

  it('passes the store error code through', async () => {
    mockCreate.mockResolvedValue({ ok: false, error: 'draftLimitReached' });

    expect(await createPositionDraft({ id: DRAFT_ID, kind: 'puzzle', payload: PAYLOAD })).toEqual({
      error: 'draftLimitReached',
    });
  });

  it('reports a thrown error through handleServerActionError', async () => {
    const boom = new Error('db down');
    mockCreate.mockRejectedValue(boom);
    mockHandleServerActionError.mockReturnValue({ success: false, error: 'unexpected_error' });

    const result = await createPositionDraft({ id: DRAFT_ID, kind: 'memory', payload: PAYLOAD });

    expect(mockHandleServerActionError).toHaveBeenCalledWith(boom, '[createPositionDraft]');
    expect(result).toEqual({ success: false, error: 'unexpected_error' });
  });
});
