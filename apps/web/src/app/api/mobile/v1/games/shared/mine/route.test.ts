import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { GET } from './route';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');

const listOwnMobileSharedGames = vi.fn();
vi.mock('@/lib/mobile-api/shared-games', () => ({
  // Normalising the locale is the module's own (tested there); here it only marks what was read.
  mobileSharedGamesLocale: (value: string | null) => `normalised:${value}`,
  listOwnMobileSharedGames: (...args: unknown[]) => listOwnMobileSharedGames(...args),
}));

const PAGE = { games: [], page: 3, hasMore: true };
const get = (query = '') =>
  GET(
    new Request(`http://localhost/api/mobile/v1/games/shared/mine${query}`, {
      headers: { Authorization: 'Bearer t' },
    })
  );

describe('GET /api/mobile/v1/games/shared/mine', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    listOwnMobileSharedGames.mockReset().mockResolvedValue(PAGE);
  });

  it("answers the member's own page for the page and locale asked for", async () => {
    const response = await get('?page=3&locale=ja');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PAGE);
    expect(listOwnMobileSharedGames).toHaveBeenCalledWith('u1', {
      page: 3,
      locale: 'normalised:ja',
    });
  });

  it('reads a missing page as the first', async () => {
    await get();

    expect(listOwnMobileSharedGames).toHaveBeenCalledWith('u1', {
      page: 1,
      locale: 'normalised:null',
    });
  });

  it('answers the guard’s refusal as is, reading nothing', async () => {
    authorizeMobileRequest.mockResolvedValueOnce({
      ok: false,
      response: Response.json({ error: 'banned' }, { status: 403 }),
    });

    const response = await get();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'banned' });
    expect(listOwnMobileSharedGames).not.toHaveBeenCalled();
  });

  it('refuses a member without a username with 403 profileRequired', async () => {
    userHasProfile.mockResolvedValueOnce(false);

    const response = await get();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
  });

  it('answers 503 when the list cannot be read', async () => {
    listOwnMobileSharedGames.mockRejectedValueOnce(new Error('db down'));

    expect((await get()).status).toBe(503);
  });
});
