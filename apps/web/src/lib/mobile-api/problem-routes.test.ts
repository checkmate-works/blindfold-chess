import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { RATE_LIMITS } from '@/lib/security/rate-limit';

import {
  likedProblemsGet,
  ownProblemsGet,
  problemDelete,
  problemEditGet,
  problemGet,
  problemHistoryGet,
  problemPatch,
} from './problem-routes';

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

const loadMobileProblemHistory = vi.fn();
vi.mock('./problem-history', () => ({
  loadMobileProblemHistory: (...args: unknown[]) => loadMobileProblemHistory(...args),
}));

const writes = vi.hoisted(() => ({
  readProblemEditSource: vi.fn(),
  readProblemUpdateRequest: vi.fn(),
  updateMobileProblem: vi.fn(),
  deleteMobileProblem: vi.fn(),
}));
vi.mock('./problem-writes', () => writes);

const PROBLEM = { id: 'p1', title: 'Mate in two' };
const request = (query = '', headers: HeadersInit = { Authorization: 'Bearer t' }) =>
  new Request(`http://localhost/api/mobile/v1/x${query}`, { headers });
const params = { params: Promise.resolve({ id: 'p1' }) };

beforeEach(() => {
  authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
  userHasProfile.mockReset().mockResolvedValue(true);
  listOwnMobileProblems.mockReset();
  loadMobileProblemHistory.mockReset();
  for (const mock of Object.values(writes)) mock.mockReset();
});

const refusedToken = () => ({
  ok: false,
  response: Response.json({ error: 'unauthorized' }, { status: 401 }),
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

describe('problemHistoryGet', () => {
  const HISTORY = { revisions: [{ id: 'r1', createdAt: '2026-12-01T10:00:00.000Z', changes: [] }] };

  it('answers without a token, reading for no viewer and asking the Auth server nothing', async () => {
    loadMobileProblemHistory.mockResolvedValue(HISTORY);
    const response = await problemHistoryGet('x', 'puzzle')(request('', {}), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(HISTORY);
    expect(loadMobileProblemHistory).toHaveBeenCalledOnce();
    expect(loadMobileProblemHistory.mock.calls[0]?.[2]).toBeUndefined();
    expect(authorizeMobileRequest).not.toHaveBeenCalled();
  });

  it('reads for the viewer when a token was sent, asking for no username', async () => {
    userHasProfile.mockResolvedValue(false);
    loadMobileProblemHistory.mockResolvedValue(HISTORY);
    const response = await problemHistoryGet('x', 'memory')(request(), params);

    expect(await response.json()).toEqual(HISTORY);
    expect(loadMobileProblemHistory).toHaveBeenCalledExactlyOnceWith('memory', 'p1', 'u1');
  });

  it('passes a refused token on, reading nothing, not even as a signed-out viewer', async () => {
    authorizeMobileRequest.mockResolvedValue(refusedToken());
    const response = await problemHistoryGet('x', 'puzzle')(request(), params);

    expect(response.status).toBe(401);
    expect(loadMobileProblemHistory).not.toHaveBeenCalled();
  });

  it('answers 404 for a problem that is not offered, with a token and without', async () => {
    loadMobileProblemHistory.mockResolvedValue(null);
    for (const sent of [request(), request('', {})]) {
      const response = await problemHistoryGet('x', 'puzzle')(sent, params);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({ error: 'notFound' });
    }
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

describe('problemEditGet', () => {
  it("answers the author's edit source, charging no rate limit and asking for no profile", async () => {
    userHasProfile.mockResolvedValue(false);
    writes.readProblemEditSource.mockResolvedValue(PROBLEM);
    const sent = request();
    const response = await problemEditGet('x', 'memory')(sent, params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PROBLEM);
    expect(writes.readProblemEditSource).toHaveBeenCalledExactlyOnceWith('u1', 'memory', 'p1');
    expect(authorizeMobileRequest).toHaveBeenCalledExactlyOnceWith(sent);
  });

  it('answers 404 for a problem that is not the caller’s to edit', async () => {
    writes.readProblemEditSource.mockResolvedValue(null);
    const response = await problemEditGet('x', 'puzzle')(request(), params);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });

  it('reads nothing for a refused token', async () => {
    authorizeMobileRequest.mockResolvedValue(refusedToken());
    expect((await problemEditGet('x', 'puzzle')(request(), params)).status).toBe(401);
    expect(writes.readProblemEditSource).not.toHaveBeenCalled();
  });
});

describe('problemPatch', () => {
  const WRITE = { title: 'Mate in three' };
  const patch = (body: string) =>
    new Request('http://localhost/api/mobile/v1/x', { method: 'PATCH', body });

  it.each([
    ['puzzle', RATE_LIMITS.updatePuzzle],
    ['memory', RATE_LIMITS.updatePosition],
  ] as const)("saves the edit of a %s, charging the web's own limit", async (kind, rateLimit) => {
    writes.readProblemUpdateRequest.mockReturnValue(WRITE);
    writes.updateMobileProblem.mockResolvedValue({ id: 'p1' });
    const sent = patch('{"title":"Mate in three"}');
    const response = await problemPatch('x', kind)(sent, params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: 'p1' });
    expect(authorizeMobileRequest).toHaveBeenCalledExactlyOnceWith(sent, { rateLimit });
    expect(writes.readProblemUpdateRequest).toHaveBeenCalledExactlyOnceWith(WRITE, kind);
    expect(writes.updateMobileProblem).toHaveBeenCalledExactlyOnceWith('u1', kind, 'p1', WRITE);
  });

  it('answers a refused body under its own name and status, writing nothing', async () => {
    writes.readProblemUpdateRequest.mockReturnValue({ error: 'titleRequired', status: 422 });
    const response = await problemPatch('x', 'puzzle')(patch('not json'), params);

    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'titleRequired' });
    expect(writes.readProblemUpdateRequest).toHaveBeenCalledExactlyOnceWith(undefined, 'puzzle');
    expect(writes.updateMobileProblem).not.toHaveBeenCalled();
  });

  it.each([
    ['notFound', 404],
    ['moderation.termsAcceptanceRequired', 403],
  ])('answers %s from the write with %d', async (error, status) => {
    writes.readProblemUpdateRequest.mockReturnValue(WRITE);
    writes.updateMobileProblem.mockResolvedValue({ error, status });
    const response = await problemPatch('x', 'puzzle')(patch('{}'), params);

    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
  });

  it('writes nothing for a refused token', async () => {
    authorizeMobileRequest.mockResolvedValue(refusedToken());
    expect((await problemPatch('x', 'puzzle')(patch('{}'), params)).status).toBe(401);
    expect(writes.updateMobileProblem).not.toHaveBeenCalled();
  });
});

describe('problemDelete', () => {
  it.each([
    ['puzzle', RATE_LIMITS.deletePuzzle],
    ['memory', RATE_LIMITS.deletePosition],
  ] as const)("deletes a %s, charging the web's own limit", async (kind, rateLimit) => {
    writes.deleteMobileProblem.mockResolvedValue({ success: true });
    const sent = request();
    const response = await problemDelete('x', kind)(sent, params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(authorizeMobileRequest).toHaveBeenCalledExactlyOnceWith(sent, { rateLimit });
    expect(writes.deleteMobileProblem).toHaveBeenCalledExactlyOnceWith('u1', kind, 'p1');
  });

  it('answers 404 for a problem that is not the caller’s', async () => {
    writes.deleteMobileProblem.mockResolvedValue({ error: 'notFound', status: 404 });
    const response = await problemDelete('x', 'puzzle')(request(), params);

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });

  it('deletes nothing for a refused token', async () => {
    authorizeMobileRequest.mockResolvedValue(refusedToken());
    expect((await problemDelete('x', 'puzzle')(request(), params)).status).toBe(401);
    expect(writes.deleteMobileProblem).not.toHaveBeenCalled();
  });
});
