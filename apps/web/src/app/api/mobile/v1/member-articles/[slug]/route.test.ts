import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { mobileError } from '@/lib/mobile-api/response';

import { GET } from './route';

vi.mock('@/lib/mobile-api/auth');

vi.mock('@/lib/auth');

const getMobileMemberArticle = vi.fn();
vi.mock('@/lib/mobile-api/member-articles', () => ({
  getMobileMemberArticle: (...args: unknown[]) => getMobileMemberArticle(...args),
}));

const ARTICLE = { id: 'a1', slug: '3f9a', title: 'Mine', self: false, checked: true };

const get = () =>
  GET(new Request('http://localhost/api/mobile/v1/member-articles/3f9a'), {
    params: Promise.resolve({ slug: '3f9a' }),
  });

describe('GET /api/mobile/v1/member-articles/[slug]', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    getMobileMemberArticle.mockReset().mockResolvedValue(ARTICLE);
  });

  it('answers the article as the viewer may see it', async () => {
    const response = await get();

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(ARTICLE);
    expect(getMobileMemberArticle).toHaveBeenCalledWith('u1', '3f9a');
  });

  it.each([
    ['signed out', 'unauthorized', 401],
    ['suspended', 'banned', 403],
  ] as const)(
    'refuses a viewer who is %s without reading the article',
    async (_l, code, status) => {
      authorizeMobileRequest.mockResolvedValue({ ok: false, response: mobileError(code, status) });

      expect((await get()).status).toBe(status);
      expect(getMobileMemberArticle).not.toHaveBeenCalled();
    }
  );

  it('refuses a member without a username, who could not report or block the author', async () => {
    userHasProfile.mockResolvedValue(false);
    const response = await get();

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(getMobileMemberArticle).not.toHaveBeenCalled();
  });

  it('answers 404 for an article the viewer may not be shown', async () => {
    getMobileMemberArticle.mockResolvedValue(undefined);
    const response = await get();

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });
});
