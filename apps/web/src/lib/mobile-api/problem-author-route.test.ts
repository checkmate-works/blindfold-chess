import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { mobileError } from '@/lib/mobile-api/response';

import { problemAuthorGet } from './problem-author-route';

vi.mock('@/lib/mobile-api/auth');

const userHasProfile = vi.fn();
vi.mock('@/lib/auth', () => ({
  userHasProfile: (...args: unknown[]) => userHasProfile(...args),
}));

const loadMobileProblemAuthor = vi.fn();
vi.mock('./problem-author', () => ({
  loadMobileProblemAuthor: (...args: unknown[]) => loadMobileProblemAuthor(...args),
}));

const ID = '11111111-1111-4111-8111-111111111111';
const params = { params: Promise.resolve({ id: ID }) };
const request = new Request(`http://localhost/api/mobile/v1/puzzles/${ID}/author`);
const GET = problemAuthorGet('puzzles/[id]/author', 'puzzle');

const AUTHOR = {
  author: { userId: 'a1', username: 'author', displayName: null, avatarUrl: null },
  self: false,
};

describe('problemAuthorGet', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    loadMobileProblemAuthor.mockReset().mockResolvedValue(AUTHOR);
  });

  it('answers the author as the signed-in member may see them', async () => {
    const response = await GET(request, params);

    expect(await response.json()).toEqual(AUTHOR);
    expect(loadMobileProblemAuthor).toHaveBeenCalledWith('u1', 'puzzle', ID);
  });

  it('refuses a viewer the guard refuses (signed out, suspended) without reading the author', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: mobileError('unauthorized', 401),
    });

    expect((await GET(request, params)).status).toBe(401);
    expect(loadMobileProblemAuthor).not.toHaveBeenCalled();
  });

  it('refuses a member without a username, who could not report or block the author', async () => {
    userHasProfile.mockResolvedValue(false);
    const response = await GET(request, params);

    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(loadMobileProblemAuthor).not.toHaveBeenCalled();
  });

  it('answers 404 for a problem outside the featured set', async () => {
    loadMobileProblemAuthor.mockResolvedValue(undefined);

    expect((await GET(request, params)).status).toBe(404);
  });
});
