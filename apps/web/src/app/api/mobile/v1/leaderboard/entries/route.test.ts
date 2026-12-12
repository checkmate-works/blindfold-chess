import { NextResponse } from 'next/server';

import type { MobileLeaderboardPageResponse } from '@blindfold-chess/features/mobile-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { loadMobileLeaderboardPage } from '@/lib/mobile-api/leaderboard';

import { GET } from './route';

vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/mobile-api/leaderboard', () => ({ loadMobileLeaderboardPage: vi.fn() }));

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));

const request = (query: string) =>
  new Request(`https://example.test/api/mobile/v1/leaderboard/entries${query}`, {
    headers: { Authorization: 'Bearer token' },
  });

const PAGE: MobileLeaderboardPageResponse = {
  period: 'all-time',
  module: 'square_colors',
  key: 'default',
  page: 1,
  pageSize: 50,
  totalCount: 0,
  entries: [],
  viewerEntry: null,
  viewerHidden: false,
};

describe('GET /api/mobile/v1/leaderboard/entries', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    vi.mocked(loadMobileLeaderboardPage).mockReset().mockResolvedValue(PAGE);
  });

  it('answers the page loaded for the signed-in member', async () => {
    const response = await GET(request('?module=square_colors&key=default&period=weekly&page=3'));

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PAGE);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(loadMobileLeaderboardPage).toHaveBeenCalledWith('u1', {
      module: 'square_colors',
      key: 'default',
      period: 'weekly',
      page: 3,
    });
  });

  it('defaults to the all-time board and its first page', async () => {
    await GET(request('?module=square_colors&key=default'));

    expect(loadMobileLeaderboardPage).toHaveBeenCalledWith('u1', {
      module: 'square_colors',
      key: 'default',
      period: 'all-time',
      page: 1,
    });
  });

  it('answers 403 profileRequired to a member with no username', async () => {
    userHasProfile.mockResolvedValue(false);

    const response = await GET(request('?module=square_colors&key=default'));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(userHasProfile).toHaveBeenCalledWith('u1');
    expect(loadMobileLeaderboardPage).not.toHaveBeenCalled();
  });

  it.each([
    ['no module', '?key=default'],
    ['an unknown module', '?module=nope&key=default'],
    ['no key', '?module=square_colors'],
    ['a key the module does not have', '?module=square_colors&key=white'],
    ['an unknown period', '?module=square_colors&key=default&period=daily'],
    ['page 0', '?module=square_colors&key=default&page=0'],
    ['an empty page', '?module=square_colors&key=default&page='],
    ['a fractional page', '?module=square_colors&key=default&page=1.5'],
    ['a non-numeric page', '?module=square_colors&key=default&page=two'],
  ])('answers 400 invalidInput to %s', async (_label, query) => {
    const response = await GET(request(query));

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalidInput' });
    expect(loadMobileLeaderboardPage).not.toHaveBeenCalled();
  });

  it('passes the auth failure through untouched', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: NextResponse.json({ error: 'banned' }, { status: 403 }),
    });

    const response = await GET(request('?module=square_colors&key=default'));

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'banned' });
    expect(userHasProfile).not.toHaveBeenCalled();
    expect(loadMobileLeaderboardPage).not.toHaveBeenCalled();
  });

  it("answers 503 rather than a page when the viewer's blocks cannot be applied", async () => {
    vi.mocked(loadMobileLeaderboardPage).mockRejectedValue(new Error('blocks failed'));

    const response = await GET(request('?module=square_colors&key=default'));

    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'temporarilyUnavailable' });
  });
});
