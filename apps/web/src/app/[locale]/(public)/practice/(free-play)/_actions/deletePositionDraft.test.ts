import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticateAndGuard as mockAuthenticateAndGuard } from '@/lib/__mocks__/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

const mockDelete = vi.fn();
const mockHandleServerActionError = vi.fn();

vi.mock('@/lib/auth');
vi.mock('@/lib/security/rate-limit');
vi.mock('@/lib/position-drafts/store', () => ({
  deletePositionDraftForUser: (...args: unknown[]) => mockDelete(...args),
}));
vi.mock('@/lib/server-action-error', () => ({
  handleServerActionError: (...args: unknown[]) => mockHandleServerActionError(...args),
}));

const USER_ID = '00000000-0000-4000-8000-000000000001';
const DRAFT_ID = '00000000-0000-4000-8000-0000000000d1';

// Loaded once at module scope: the `vi.mock` calls above are hoisted over
// this, and importing inside a test would charge the graph's load time to
// that test's timeout.
const { deletePositionDraft } = await import('./deletePositionDraft');

describe('deletePositionDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: USER_ID } });
  });

  it('deletes the draft under the draft-deletion rate limit', async () => {
    mockDelete.mockResolvedValue({ ok: true });

    expect(await deletePositionDraft({ id: DRAFT_ID })).toEqual({ success: true });
    expect(mockAuthenticateAndGuard).toHaveBeenCalledWith(RATE_LIMITS.deletePositionDraft);
    expect(mockDelete).toHaveBeenCalledWith(USER_ID, DRAFT_ID, undefined);
  });

  it('passes on the only revision to delete', async () => {
    mockDelete.mockResolvedValue({ ok: true });
    await deletePositionDraft({ id: DRAFT_ID, revision: 1 });
    expect(mockDelete).toHaveBeenCalledWith(USER_ID, DRAFT_ID, 1);
  });

  it('returns notFound for a draft that is already gone', async () => {
    mockDelete.mockResolvedValue({ ok: false, error: 'notFound' });

    expect(await deletePositionDraft({ id: DRAFT_ID })).toEqual({ error: 'notFound' });
  });

  it('returns the guard error without touching the store', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'banned' });

    expect(await deletePositionDraft({ id: DRAFT_ID })).toEqual({ error: 'banned' });
    expect(mockDelete).not.toHaveBeenCalled();
  });

  it('reports a thrown error through handleServerActionError', async () => {
    const boom = new Error('db down');
    mockDelete.mockRejectedValue(boom);
    mockHandleServerActionError.mockReturnValue({ success: false, error: 'unexpected_error' });

    await deletePositionDraft({ id: DRAFT_ID });

    expect(mockHandleServerActionError).toHaveBeenCalledWith(boom, '[deletePositionDraft]');
  });
});
