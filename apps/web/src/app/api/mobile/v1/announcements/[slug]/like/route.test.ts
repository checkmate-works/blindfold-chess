import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { GET, POST } from './route';

vi.mock('@/lib/mobile-api/auth');

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));
vi.mock('@/lib/security/rate-limit', () => ({ RATE_LIMITS: { toggleLike: {} } }));

const getMobileAnnouncementVariantId = vi.fn();
vi.mock('@/lib/mobile-api/announcements', () => ({
  mobileAnnouncementLocale: (value: string | null) => value ?? 'en',
  getMobileAnnouncementVariantId: (...args: unknown[]) => getMobileAnnouncementVariantId(...args),
}));

const getAnnouncementLikeMeta = vi.fn();
const toggleAnnouncementLike = vi.fn();
vi.mock('@/lib/db/announcement-likes', () => ({
  ANNOUNCEMENT_LIKE_TARGET: 'announcement',
  getAnnouncementLikeMeta: (...args: unknown[]) => getAnnouncementLikeMeta(...args),
  toggleAnnouncementLike: (...args: unknown[]) => toggleAnnouncementLike(...args),
}));

const logActivityEvent = vi.fn();
vi.mock('@/lib/users/activity-log', () => ({
  logActivityEvent: (...args: unknown[]) => logActivityEvent(...args),
}));

const SLUG = 'coin-retirement';
const VARIANT_ID = '11111111-1111-4111-8111-111111111111';
const params = { params: Promise.resolve({ slug: SLUG }) };
const request = (method: string, token?: string) =>
  new Request(`http://localhost/api/mobile/v1/announcements/${SLUG}/like?locale=ja`, {
    method,
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

describe('/api/mobile/v1/announcements/[slug]/like', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    getMobileAnnouncementVariantId.mockReset().mockResolvedValue(VARIANT_ID);
    getAnnouncementLikeMeta.mockReset().mockResolvedValue({ likeCount: 3, likedByMe: true });
    toggleAnnouncementLike.mockReset().mockResolvedValue({ liked: true, likeCount: 4 });
    logActivityEvent.mockReset();
  });

  it('answers the slug-wide count without a token, as not liked', async () => {
    getAnnouncementLikeMeta.mockResolvedValue({ likeCount: 3, likedByMe: false });
    const response = await GET(request('GET'), params);

    expect(await response.json()).toEqual({ liked: false, likeCount: 3 });
    expect(getAnnouncementLikeMeta).toHaveBeenCalledWith(SLUG, undefined);
  });

  it('toggles the like as the token member and logs it', async () => {
    const response = await POST(request('POST', 't'), params);

    expect(await response.json()).toEqual({ liked: true, likeCount: 4 });
    expect(toggleAnnouncementLike).toHaveBeenCalledWith({
      actor: { kind: 'user', userId: 'u1' },
      slug: SLUG,
      displayedVariantId: VARIANT_ID,
    });
    expect(logActivityEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'u1', action: 'like', targetType: 'announcement' })
    );
  });

  it('answers 404 for a notice the app does not offer, without touching likes', async () => {
    getMobileAnnouncementVariantId.mockResolvedValue(null);

    expect((await POST(request('POST', 't'), params)).status).toBe(404);
    expect(toggleAnnouncementLike).not.toHaveBeenCalled();
  });
});
