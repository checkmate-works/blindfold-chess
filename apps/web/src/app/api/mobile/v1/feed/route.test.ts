import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { GET } from './route';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');

const listMobileFeed = vi.fn();
vi.mock('@/lib/mobile-api/feed', () => ({
  listMobileFeed: (...args: unknown[]) => listMobileFeed(...args),
}));
vi.mock('@/lib/mobile-api/shared-games', () => ({
  // Normalising the locale is the module's own (tested there); here it only marks what was read.
  mobileSharedGamesLocale: (value: string | null) => `normalised:${value}`,
}));

const PAGE = { items: [], page: 2, hasMore: true };
const get = (query = '') =>
  GET(
    new Request(`http://localhost/api/mobile/v1/feed${query}`, {
      headers: { Authorization: 'Bearer t' },
    })
  );

describe('GET /api/mobile/v1/feed', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    listMobileFeed.mockReset().mockResolvedValue(PAGE);
  });

  it('answers the page and locale asked for', async () => {
    const response = await get('?page=2&locale=ja');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PAGE);
    expect(listMobileFeed).toHaveBeenCalledWith('u1', { page: 2, locale: 'normalised:ja' });
  });

  it.each(['', '?page=x', '?page=0', '?page=-3'])('reads %o as the first page', async (query) => {
    await get(query);

    expect(listMobileFeed).toHaveBeenCalledWith('u1', { page: 1, locale: 'normalised:null' });
  });

  it.each([
    [401, 'unauthorized'],
    [403, 'banned'],
  ])('answers the guard’s %i %s as is, reading nothing', async (status, error) => {
    authorizeMobileRequest.mockResolvedValueOnce({
      ok: false,
      response: Response.json({ error }, { status }),
    });

    const response = await get();
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(listMobileFeed).not.toHaveBeenCalled();
  });

  it('refuses a member without a username with 403 profileRequired', async () => {
    userHasProfile.mockResolvedValueOnce(false);

    const response = await get();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(listMobileFeed).not.toHaveBeenCalled();
  });

  it('answers 503 when the timeline cannot be read (the blocks included)', async () => {
    listMobileFeed.mockRejectedValueOnce(new Error('db down'));

    expect((await get()).status).toBe(503);
  });
});
