import { NextResponse } from 'next/server';

import type { MobileAnnouncementCommentsResponse } from '@blindfold-chess/features/mobile-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { loadMobileAnnouncementComments } from '@/lib/mobile-api/announcement-comments';

import { GET } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/mobile-api/announcement-comments', () => ({
  loadMobileAnnouncementComments: vi.fn(),
}));

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));

const getMobileAnnouncementVariantId = vi.fn();
vi.mock('@/lib/mobile-api/announcements', () => ({
  mobileAnnouncementLocale: (value: string | null) => value ?? 'en',
  getMobileAnnouncementVariantId: (...args: unknown[]) => getMobileAnnouncementVariantId(...args),
}));

const SLUG = 'coin-retirement';
const VARIANT_ID = '11111111-1111-4111-8111-111111111111';
const params = { params: Promise.resolve({ slug: SLUG }) };
const request = () =>
  new Request(`https://example.test/api/mobile/v1/announcements/${SLUG}/comments?locale=ja`, {
    headers: { Authorization: 'Bearer token' },
  });

const RESPONSE: MobileAnnouncementCommentsResponse = {
  comments: [
    {
      id: 'c1',
      threadId: null,
      body: 'Nice change',
      createdAt: '2026-12-01T00:00:00.000Z',
      edited: false,
      author: { userId: 'a1', username: 'author', displayName: null, avatarUrl: null },
      self: false,
    },
  ],
};

describe('GET /api/mobile/v1/announcements/[slug]/comments', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    getMobileAnnouncementVariantId.mockReset().mockResolvedValue(VARIANT_ID);
    vi.mocked(loadMobileAnnouncementComments).mockReset().mockResolvedValue(RESPONSE);
  });

  it('answers the comments loaded for the signed-in member', async () => {
    const response = await GET(request(), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(RESPONSE);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(getMobileAnnouncementVariantId).toHaveBeenCalledWith(SLUG, 'ja');
    expect(loadMobileAnnouncementComments).toHaveBeenCalledWith('u1', SLUG);
  });

  it('answers 401 to a signed-out request, reading nothing', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'unauthorized' }, { status: 401 }),
    });

    const response = await GET(request(), params);

    expect(response.status).toBe(401);
    expect(userHasProfile).not.toHaveBeenCalled();
    expect(loadMobileAnnouncementComments).not.toHaveBeenCalled();
  });

  it('passes a suspended member’s 403 through untouched', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'banned' }, { status: 403 }),
    });

    const response = await GET(request(), params);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'banned' });
    expect(loadMobileAnnouncementComments).not.toHaveBeenCalled();
  });

  it('answers 403 profileRequired to a member with no username', async () => {
    userHasProfile.mockResolvedValue(false);

    const response = await GET(request(), params);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(userHasProfile).toHaveBeenCalledWith('u1');
    expect(loadMobileAnnouncementComments).not.toHaveBeenCalled();
  });

  it('answers 404 notFound for a slug the app does not show', async () => {
    getMobileAnnouncementVariantId.mockResolvedValue(null);

    const response = await GET(request(), params);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
    expect(loadMobileAnnouncementComments).not.toHaveBeenCalled();
  });

  it("answers 503 rather than comments when the viewer's blocks cannot be applied", async () => {
    vi.mocked(loadMobileAnnouncementComments).mockRejectedValue(new Error('blocks failed'));

    const response = await GET(request(), params);

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'temporarilyUnavailable' });
  });
});
