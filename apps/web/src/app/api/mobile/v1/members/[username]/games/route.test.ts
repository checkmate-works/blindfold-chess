import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { mobileError } from '@/lib/mobile-api/response';

import { GET } from './route';

vi.mock('@/lib/mobile-api/auth');

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));

const findMobileMemberId = vi.fn();
vi.mock('@/lib/mobile-api/member-profile', () => ({
  findMobileMemberId: (...args: unknown[]) => findMobileMemberId(...args),
}));

const listMobileSharedGamesByAuthor = vi.fn();
vi.mock('@/lib/mobile-api/shared-games', () => ({
  listMobileSharedGamesByAuthor: (...args: unknown[]) => listMobileSharedGamesByAuthor(...args),
  mobileSharedGamesLocale: (value: string | null) => value ?? 'en',
}));

const PAGE = { games: [], page: 1, hasMore: false };

const get = (query = '') =>
  GET(new Request(`http://localhost/api/mobile/v1/members/alice/games${query}`), {
    params: Promise.resolve({ username: 'alice' }),
  });

describe('GET /api/mobile/v1/members/[username]/games', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    findMobileMemberId.mockReset().mockResolvedValue('a1');
    listMobileSharedGamesByAuthor.mockReset().mockResolvedValue(PAGE);
  });

  it("answers the asked-for page of the member's games as the viewer may see them", async () => {
    const response = await get('?page=3&locale=ja');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PAGE);
    expect(findMobileMemberId).toHaveBeenCalledWith('u1', 'alice');
    expect(listMobileSharedGamesByAuthor).toHaveBeenCalledWith('u1', 'a1', {
      page: 3,
      locale: 'ja',
    });
  });

  it('reads the first page in English when neither is given', async () => {
    await get();

    expect(listMobileSharedGamesByAuthor).toHaveBeenCalledWith('u1', 'a1', {
      page: 1,
      locale: 'en',
    });
  });

  it.each([
    ['signed out', 'unauthorized', 401],
    ['suspended', 'banned', 403],
  ] as const)(
    'refuses a viewer who is %s without looking for the member',
    async (_l, code, status) => {
      authorizeMobileRequest.mockResolvedValue({ ok: false, response: mobileError(code, status) });

      expect((await get()).status).toBe(status);
      expect(findMobileMemberId).not.toHaveBeenCalled();
    }
  );

  it('refuses a member without a username, who could not report or block the author', async () => {
    userHasProfile.mockResolvedValue(false);
    const response = await get();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(findMobileMemberId).not.toHaveBeenCalled();
  });

  it('answers 404 for a member the viewer may not be shown, reading no games', async () => {
    findMobileMemberId.mockResolvedValue(null);
    const response = await get();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
    expect(listMobileSharedGamesByAuthor).not.toHaveBeenCalled();
  });
});
