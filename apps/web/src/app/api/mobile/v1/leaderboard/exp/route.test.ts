import { NextResponse } from 'next/server';

import type { MobileExpLeaderboardPageResponse } from '@blindfold-chess/features/mobile-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { loadMobileExpLeaderboardPage } from '@/lib/mobile-api/exp-leaderboard';

import { GET } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/mobile-api/exp-leaderboard', () => ({ loadMobileExpLeaderboardPage: vi.fn() }));

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));

const request = (query: string) =>
  new Request(`https://example.test/api/mobile/v1/leaderboard/exp${query}`, {
    headers: { Authorization: 'Bearer token' },
  });

const PAGE: MobileExpLeaderboardPageResponse = {
  period: 'all-time',
  page: 1,
  pageSize: 20,
  totalCount: 0,
  entries: [],
  viewerEntry: null,
  viewerHidden: false,
};

describe('GET /api/mobile/v1/leaderboard/exp', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    vi.mocked(loadMobileExpLeaderboardPage).mockReset().mockResolvedValue(PAGE);
  });

  it('answers the page loaded for the signed-in member', async () => {
    const response = await GET(request('?period=weekly&page=2'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PAGE);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(loadMobileExpLeaderboardPage).toHaveBeenCalledWith('u1', { period: 'weekly', page: 2 });
  });

  it('defaults to all time and the first page', async () => {
    await GET(request(''));

    expect(loadMobileExpLeaderboardPage).toHaveBeenCalledWith('u1', {
      period: 'all-time',
      page: 1,
    });
  });

  it('answers 403 profileRequired to a member with no username', async () => {
    userHasProfile.mockResolvedValue(false);

    const response = await GET(request(''));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(loadMobileExpLeaderboardPage).not.toHaveBeenCalled();
  });

  it.each([
    ['an unknown period', '?period=daily'],
    ['page 0', '?page=0'],
    ['an empty page', '?page='],
    ['a fractional page', '?page=1.5'],
  ])('answers 400 invalidInput to %s', async (_label, query) => {
    const response = await GET(request(query));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalidInput' });
    expect(loadMobileExpLeaderboardPage).not.toHaveBeenCalled();
  });

  it('passes the auth failure through untouched', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'signedOut' }, { status: 401 }),
    });

    const response = await GET(request(''));

    expect(response.status).toBe(401);
    expect(userHasProfile).not.toHaveBeenCalled();
    expect(loadMobileExpLeaderboardPage).not.toHaveBeenCalled();
  });

  it("answers 503 rather than a page when the viewer's blocks cannot be applied", async () => {
    vi.mocked(loadMobileExpLeaderboardPage).mockRejectedValue(new Error('blocks failed'));

    const response = await GET(request(''));

    expect(response.status).toBe(503);
  });
});
