import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { likedProblemsGet, ownProblemsGet, problemGet } from './problem-routes';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');

const listOwnMobileProblems = vi.fn();
vi.mock('./own-problems', () => ({
  listOwnMobileProblems: (...args: unknown[]) => listOwnMobileProblems(...args),
}));

const listLikedMobileProblems = vi.fn();
vi.mock('./liked', () => ({
  listLikedMobileProblems: (...args: unknown[]) => listLikedMobileProblems(...args),
}));

const PROBLEM = { id: 'p1', title: 'Mate in two' };
const request = (query = '', headers: HeadersInit = { Authorization: 'Bearer t' }) =>
  new Request(`http://localhost/api/mobile/v1/x${query}`, { headers });
const params = { params: Promise.resolve({ id: 'p1' }) };

beforeEach(() => {
  authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
  userHasProfile.mockReset().mockResolvedValue(true);
  listOwnMobileProblems.mockReset();
});

describe('problemGet', () => {
  it('answers a featured problem without asking who the caller is', async () => {
    const load = vi.fn().mockResolvedValue(PROBLEM);
    const response = await problemGet('x', load)(request(), params);

    expect(await response.json()).toEqual(PROBLEM);
    expect(load).toHaveBeenCalledExactlyOnceWith('p1');
    expect(authorizeMobileRequest).not.toHaveBeenCalled();
  });

  it("answers the caller's own problem that is not featured", async () => {
    const load = vi.fn(async (_id: string, viewerId?: string) =>
      viewerId === 'u1' ? PROBLEM : null
    );
    const response = await problemGet('x', load)(request(), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PROBLEM);
  });

  it('answers 404 without a token, and for a problem that is not the caller’s', async () => {
    const load = vi.fn().mockResolvedValue(null);
    expect((await problemGet('x', load)(request(), params)).status).toBe(404);

    load.mockClear();
    expect((await problemGet('x', load)(request('', {}), params)).status).toBe(404);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('passes a refused token on, so the app can refresh its session', async () => {
    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: Response.json({ error: 'unauthorized' }, { status: 401 }),
    });
    const load = vi.fn().mockResolvedValue(null);
    expect((await problemGet('x', load)(request(), params)).status).toBe(401);
  });
});

describe('ownProblemsGet', () => {
  it("answers the member's own page", async () => {
    const page = { problems: [], page: 3, hasMore: false };
    listOwnMobileProblems.mockResolvedValue(page);
    const response = await ownProblemsGet('x', 'puzzle')(request('?page=3'));

    expect(await response.json()).toEqual(page);
    expect(listOwnMobileProblems).toHaveBeenCalledWith('u1', 'puzzle', 3);
  });

  it('refuses a user without a username, reading nothing', async () => {
    userHasProfile.mockResolvedValue(false);
    const response = await ownProblemsGet('x', 'puzzle')(request());

    expect(response.status).toBe(403);
    expect(listOwnMobileProblems).not.toHaveBeenCalled();
  });
});

describe('likedProblemsGet', () => {
  it("answers the member's liked page, and nothing without a token", async () => {
    const page = { problems: [], page: 2, hasMore: false };
    listLikedMobileProblems.mockResolvedValue(page);
    const response = await likedProblemsGet('x', 'memory')(request('?page=2'));

    expect(await response.json()).toEqual(page);
    expect(listLikedMobileProblems).toHaveBeenCalledExactlyOnceWith('u1', 'memory', 2);

    authorizeMobileRequest.mockResolvedValue({
      ok: false,
      response: Response.json({ error: 'unauthorized' }, { status: 401 }),
    });
    expect((await likedProblemsGet('x', 'memory')(request('', {}))).status).toBe(401);
    expect(listLikedMobileProblems).toHaveBeenCalledTimes(1);
  });
});
