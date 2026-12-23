import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  authenticateAndGuard as mockAuthenticateAndGuard,
  isAuthUnavailable as mockIsAuthUnavailable,
  userHasProfile,
} from '@/lib/__mocks__/auth';
import {
  MOCK_VISITOR_HASH,
  ensureVisitorHash as mockEnsureVisitorHash,
} from '@/lib/likes/__mocks__/visitor';
import { logActivityEvent } from '@/lib/users/activity-log';

import { toggleAnnouncementLikeAction } from './toggleAnnouncementLike';

const mockGetPublished = vi.fn();
const mockToggle = vi.fn();
const mockGuardByIpRateLimit = vi.fn();

vi.mock('@/lib/auth');
vi.mock('@/lib/likes/visitor');

vi.mock('@/lib/security/rate-limit-ip', () => ({
  guardByIpRateLimit: (...args: unknown[]) => mockGuardByIpRateLimit(...args),
}));

vi.mock('@/app/[locale]/(public)/announcements/_lib/queries', () => ({
  getPublishedAnnouncement: (...args: unknown[]) => mockGetPublished(...args),
}));

vi.mock('@/lib/db/announcement-likes', () => ({
  ANNOUNCEMENT_LIKE_TARGET: 'announcement',
  toggleAnnouncementLike: (...args: unknown[]) => mockToggle(...args),
}));

vi.mock('@/lib/users/activity-log');

const USER_ID = 'user-00000000-0000-0000-0000-000000000001';
const JA_VARIANT_ID = '11111111-2222-3333-4444-555555555555';

describe('toggleAnnouncementLikeAction', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockAuthenticateAndGuard.mockResolvedValue({ user: { id: USER_ID } });
    mockIsAuthUnavailable.mockResolvedValue(false);
    mockGuardByIpRateLimit.mockResolvedValue(null);
    mockGetPublished.mockResolvedValue({
      announcement: { id: JA_VARIANT_ID, slug: 'coin-retirement', visibility: 'public' },
      availableLocales: ['en', 'ja'],
    });
    mockToggle.mockResolvedValue({ liked: true, likeCount: 4 });
  });

  it('likes the variant the reader was shown and returns the slug-wide count', async () => {
    const result = await toggleAnnouncementLikeAction('coin-retirement', 'ja');

    expect(result).toEqual({ success: true, liked: true, likeCount: 4 });
    expect(mockGetPublished).toHaveBeenCalledWith('coin-retirement', 'ja');
    expect(mockToggle).toHaveBeenCalledWith({
      actor: { kind: 'user', userId: USER_ID },
      slug: 'coin-retirement',
      displayedVariantId: JA_VARIANT_ID,
    });
    expect(vi.mocked(logActivityEvent)).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'like', targetType: 'announcement' })
    );
  });

  it('lets a signed-out visitor like a public notice, without an activity log entry', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });

    const result = await toggleAnnouncementLikeAction('coin-retirement', 'ja');

    expect(result).toEqual({ success: true, liked: true, likeCount: 4 });
    expect(mockToggle).toHaveBeenCalledWith({
      actor: { kind: 'visitor', visitorHash: MOCK_VISITOR_HASH },
      slug: 'coin-retirement',
      displayedVariantId: JA_VARIANT_ID,
    });
    expect(vi.mocked(logActivityEvent)).not.toHaveBeenCalled();
  });

  it('asks a visitor to sign in to like a members-only notice they cannot read', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });
    mockGetPublished.mockResolvedValue({
      announcement: { id: JA_VARIANT_ID, visibility: 'members_only' },
    });

    expect(await toggleAnnouncementLikeAction('notice', 'ja')).toEqual({
      error: 'signInRequired',
    });
    expect(mockToggle).not.toHaveBeenCalled();
    expect(vi.mocked(logActivityEvent)).not.toHaveBeenCalled();
  });

  it('answers signInRequired while the Auth server is unreachable, without touching likes', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });
    mockIsAuthUnavailable.mockResolvedValue(true);

    expect(await toggleAnnouncementLikeAction('coin-retirement', 'ja')).toEqual({
      error: 'signInRequired',
    });
    expect(mockEnsureVisitorHash).not.toHaveBeenCalled();
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('answers rateLimited to a visitor past the per-IP limit, before reading the notice', async () => {
    mockAuthenticateAndGuard.mockResolvedValue({ error: 'signInRequired' });
    mockGuardByIpRateLimit.mockResolvedValue({ error: 'rateLimited' });

    expect(await toggleAnnouncementLikeAction('coin-retirement', 'ja')).toEqual({
      error: 'rateLimited',
    });
    expect(mockGetPublished).not.toHaveBeenCalled();
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('refuses a slug with no published variant (draft or unknown)', async () => {
    mockGetPublished.mockResolvedValue(null);

    const result = await toggleAnnouncementLikeAction('draft-only', 'en');

    expect(result).toEqual({ error: 'notFound' });
    expect(mockToggle).not.toHaveBeenCalled();
  });
  it.each(['banned', 'rateLimited'])('rejects %s before reading the notice', async (error) => {
    mockAuthenticateAndGuard.mockResolvedValue({ error });
    expect(await toggleAnnouncementLikeAction('notice', 'en')).toEqual({ error });
    expect(mockGetPublished).not.toHaveBeenCalled();
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('requires a completed profile', async () => {
    userHasProfile.mockResolvedValueOnce(false);
    expect(await toggleAnnouncementLikeAction('notice', 'en')).toEqual({
      error: 'profileRequired',
    });
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('does not log a like when the variant disappeared after the public lookup', async () => {
    mockToggle.mockResolvedValue({ error: 'notFound' });
    expect(await toggleAnnouncementLikeAction('notice', 'en')).toEqual({ error: 'notFound' });
    expect(vi.mocked(logActivityEvent)).not.toHaveBeenCalled();
  });

  it.each(['', 'a'.repeat(256)])('rejects an invalid slug without querying', async (slug) => {
    expect(await toggleAnnouncementLikeAction(slug, 'en')).toEqual({ error: 'notFound' });
    expect(mockGetPublished).not.toHaveBeenCalled();
  });

  it('rejects unsupported locales before authenticating', async () => {
    expect(await toggleAnnouncementLikeAction('notice', 'invalid')).toHaveProperty('error');
    expect(mockAuthenticateAndGuard).not.toHaveBeenCalled();
    expect(mockToggle).not.toHaveBeenCalled();
  });

  it('allows a registered reader to react to a members-only notice', async () => {
    mockGetPublished.mockResolvedValue({
      announcement: { id: JA_VARIANT_ID, visibility: 'members_only' },
    });
    expect(await toggleAnnouncementLikeAction('notice', 'ja')).toEqual({
      success: true,
      liked: true,
      likeCount: 4,
    });
    expect(vi.mocked(logActivityEvent)).toHaveBeenCalled();
  });
});
