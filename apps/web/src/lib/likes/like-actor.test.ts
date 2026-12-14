import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateAndGuard as mockAuthenticateAndGuard,
  isAuthUnavailable as mockIsAuthUnavailable,
  userHasProfile as mockUserHasProfile,
} from '@/lib/__mocks__/auth';
import {
  MOCK_VISITOR_HASH,
  ensureVisitorHash as mockEnsureVisitorHash,
} from '@/lib/likes/__mocks__/visitor';

const mockGuardByIpRateLimit = vi.fn();

vi.mock('@/lib/auth');
vi.mock('@/lib/likes/visitor');

vi.mock('@/lib/security/rate-limit-ip', () => ({
  guardByIpRateLimit: (...args: unknown[]) => mockGuardByIpRateLimit(...args),
}));

const { resolveLikeActor } = await import('./like-actor');

describe('resolveLikeActor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: 'member-1' } });
    mockIsAuthUnavailable.mockResolvedValue(false);
    mockGuardByIpRateLimit.mockResolvedValue(null);
  });

  it('likes as the member when someone is signed in, without touching the visitor cookie', async () => {
    expect(await resolveLikeActor()).toEqual({ actor: { kind: 'user', userId: 'member-1' } });
    expect(mockEnsureVisitorHash).not.toHaveBeenCalled();
    expect(mockGuardByIpRateLimit).not.toHaveBeenCalled();
  });

  it('likes as a visitor when nobody is signed in', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });

    expect(await resolveLikeActor()).toEqual({
      actor: { kind: 'visitor', visitorHash: MOCK_VISITOR_HASH },
    });
    expect(mockGuardByIpRateLimit).toHaveBeenCalledWith('anonymousLike');
  });

  it.each(['banned', 'rateLimited'])(
    'does not fall back to a visitor like for a %s member',
    async (error) => {
      mockAuthenticateAndGuard.mockResolvedValue({ error });

      expect(await resolveLikeActor()).toEqual({ error });
      expect(mockEnsureVisitorHash).not.toHaveBeenCalled();
    }
  );

  it('sends a provisional member to finish registration instead of liking as a visitor', async () => {
    mockUserHasProfile.mockResolvedValueOnce(false);

    expect(await resolveLikeActor()).toEqual({ error: 'profileRequired' });
    expect(mockEnsureVisitorHash).not.toHaveBeenCalled();
  });

  it('answers signInRequired while the Auth server is unreachable, so a member is never recorded as a visitor', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });
    mockIsAuthUnavailable.mockResolvedValue(true);

    expect(await resolveLikeActor()).toEqual({ error: 'signInRequired' });
    expect(mockGuardByIpRateLimit).not.toHaveBeenCalled();
    expect(mockEnsureVisitorHash).not.toHaveBeenCalled();
  });

  it('answers rateLimited past the per-IP limit and issues no cookie', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });
    mockGuardByIpRateLimit.mockResolvedValue({ error: 'rateLimited' });

    expect(await resolveLikeActor()).toEqual({ error: 'rateLimited' });
    expect(mockEnsureVisitorHash).not.toHaveBeenCalled();
  });
});
