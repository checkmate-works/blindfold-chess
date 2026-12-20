import { beforeEach, describe, expect, it, vi } from 'vitest';

const VIEWER = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

const mockGuardWithProfile = vi.fn();
const mockGuard = vi.fn();
vi.mock('@/lib/auth', () => ({
  authenticateGuardAndRequireProfile: (...args: unknown[]) => mockGuardWithProfile(...args),
  authenticateAndGuard: (...args: unknown[]) => mockGuard(...args),
}));

const mockBlockTargetExists = vi.fn();
const mockBlockUser = vi.fn();
const mockUnblockUser = vi.fn();
vi.mock('@/lib/moderation/block-write', () => ({
  blockTargetExists: (...args: unknown[]) => mockBlockTargetExists(...args),
  blockUser: (...args: unknown[]) => mockBlockUser(...args),
  unblockUser: (...args: unknown[]) => mockUnblockUser(...args),
}));

vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { toggleBlock: 'toggleBlock' } }));

const { blockPlayer, unblockPlayer } = await import('../blockPlayer');

describe('blockPlayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGuardWithProfile.mockResolvedValue({ user: { id: VIEWER } });
    mockBlockTargetExists.mockResolvedValue(true);
    mockBlockUser.mockResolvedValue({ changed: true });
  });

  it('blocks the member with the block rate limit', async () => {
    expect(await blockPlayer(OTHER)).toEqual({ success: true });
    expect(mockGuardWithProfile).toHaveBeenCalledWith('toggleBlock');
    expect(mockBlockUser).toHaveBeenCalledWith(VIEWER, OTHER);
  });

  it('succeeds again on a member already blocked, so a retry does not unblock', async () => {
    mockBlockUser.mockResolvedValue({ changed: false });
    expect(await blockPlayer(OTHER)).toEqual({ success: true });
    expect(mockUnblockUser).not.toHaveBeenCalled();
  });

  it('passes the guard error through', async () => {
    mockGuardWithProfile.mockResolvedValue({ error: 'signInRequired' });
    expect(await blockPlayer(OTHER)).toEqual({ error: 'signInRequired' });
    expect(mockBlockUser).not.toHaveBeenCalled();
  });

  it('refuses an id that is not a UUID', async () => {
    expect(await blockPlayer('not-a-uuid')).toEqual({ error: 'invalidInput' });
  });

  it('refuses the viewer themselves, in any case', async () => {
    expect(await blockPlayer(VIEWER.toUpperCase())).toEqual({ error: 'cannotBlockSelf' });
    expect(mockBlockUser).not.toHaveBeenCalled();
  });

  it('answers userNotFound for a member who no longer exists', async () => {
    mockBlockTargetExists.mockResolvedValue(false);
    expect(await blockPlayer(OTHER)).toEqual({ error: 'userNotFound' });
    expect(mockBlockUser).not.toHaveBeenCalled();
  });
});

describe('unblockPlayer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGuard.mockResolvedValue({ user: { id: VIEWER } });
    mockUnblockUser.mockResolvedValue({ changed: true });
  });

  it('lifts the block, without asking for a profile', async () => {
    expect(await unblockPlayer(OTHER.toUpperCase())).toEqual({ success: true });
    expect(mockGuard).toHaveBeenCalledWith('toggleBlock');
    expect(mockGuardWithProfile).not.toHaveBeenCalled();
    expect(mockUnblockUser).toHaveBeenCalledWith(VIEWER, OTHER);
  });

  it('refuses an id that is not a UUID', async () => {
    expect(await unblockPlayer('x')).toEqual({ error: 'invalidInput' });
    expect(mockUnblockUser).not.toHaveBeenCalled();
  });
});
