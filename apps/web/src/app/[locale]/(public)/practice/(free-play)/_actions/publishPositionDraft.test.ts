import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authenticateAndGuard as mockAuthenticateAndGuard } from '@/lib/__mocks__/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

const mockPublish = vi.fn();
const mockHandleServerActionError = vi.fn();

vi.mock('@/lib/auth');
vi.mock('@/lib/security/rate-limit');
vi.mock('@/lib/position-drafts/publish', () => ({
  publishPositionDraftForUser: (...args: unknown[]) => mockPublish(...args),
}));
vi.mock('@/lib/server-action-error', () => ({
  handleServerActionError: (...args: unknown[]) => mockHandleServerActionError(...args),
}));

const USER_ID = '00000000-0000-4000-8000-000000000001';
const DRAFT_ID = '00000000-0000-4000-8000-0000000000d1';
const POSITION_ID = '00000000-0000-4000-8000-0000000000e1';

// Loaded once at module scope: the `vi.mock` calls above are hoisted over
// this, and importing inside a test would charge the graph's load time to
// that test's timeout.
const { publishPositionDraft } = await import('./publishPositionDraft');

describe('publishPositionDraft', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: USER_ID } });
  });

  it.each([
    ['puzzle', RATE_LIMITS.createPuzzle],
    ['memory', RATE_LIMITS.createPosition],
  ] as const)('spends the posting rate limit of a %s', async (kind, limit) => {
    mockPublish.mockResolvedValue({ success: true, id: POSITION_ID });

    const result = await publishPositionDraft({ id: DRAFT_ID, kind, baseRevision: 2 });

    expect(mockAuthenticateAndGuard).toHaveBeenCalledWith(limit);
    expect(mockPublish).toHaveBeenCalledWith(USER_ID, DRAFT_ID, { kind, baseRevision: 2 });
    expect(result).toEqual({ success: true, id: POSITION_ID });
  });

  it('answers a conflict with the current revision and time only', async () => {
    mockPublish.mockResolvedValue({
      error: 'draftConflict',
      current: {
        id: DRAFT_ID,
        kind: 'puzzle',
        revision: 3,
        payloadVersion: 1,
        payload: {},
        updatedAt: new Date('2026-12-02T00:00:00.000Z'),
      },
    });

    expect(await publishPositionDraft({ id: DRAFT_ID, kind: 'puzzle', baseRevision: 2 })).toEqual({
      error: 'draftConflict',
      currentRevision: 3,
      currentUpdatedAt: '2026-12-02T00:00:00.000Z',
    });
  });

  it('passes the creation errors through', async () => {
    mockPublish.mockResolvedValue({ error: 'draftTagsChanged' });

    expect(await publishPositionDraft({ id: DRAFT_ID, kind: 'memory', baseRevision: 2 })).toEqual({
      error: 'draftTagsChanged',
    });
  });

  it('returns the guard error without publishing', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'rateLimited' });

    expect(await publishPositionDraft({ id: DRAFT_ID, kind: 'memory', baseRevision: 2 })).toEqual({
      error: 'rateLimited',
    });
    expect(mockPublish).not.toHaveBeenCalled();
  });

  it('reports a thrown error through handleServerActionError', async () => {
    const boom = new Error('db down');
    mockPublish.mockRejectedValue(boom);
    mockHandleServerActionError.mockReturnValue({ success: false, error: 'unexpected_error' });

    await publishPositionDraft({ id: DRAFT_ID, kind: 'memory', baseRevision: 2 });

    expect(mockHandleServerActionError).toHaveBeenCalledWith(boom, '[publishPositionDraft]');
  });
});
