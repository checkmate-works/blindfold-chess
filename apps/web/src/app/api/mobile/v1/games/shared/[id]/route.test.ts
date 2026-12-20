import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { DELETE, GET, PATCH } from './route';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');

// `after()` needs a request scope that a unit test does not have; collect the
// callbacks instead and run them where a test asserts on their effect.
const afterCallbacks: (() => Promise<void>)[] = [];
vi.mock('next/server', async (importActual) => ({
  ...(await importActual<typeof import('next/server')>()),
  after: (callback: () => Promise<void>) => {
    afterCallbacks.push(callback);
  },
}));

const checkGameTextNow = vi.fn();
vi.mock('@/lib/content/check-unchecked-game-texts', () => ({
  checkGameTextNow: (...args: unknown[]) => checkGameTextNow(...args),
}));

const getMobileSharedGame = vi.fn();
vi.mock('@/lib/mobile-api/shared-games', () => ({
  // Normalising the locale is the module's own (tested there); here it only marks what was read.
  mobileSharedGamesLocale: (value: string | null) => `normalised:${value}`,
  getMobileSharedGame: (...args: unknown[]) => getMobileSharedGame(...args),
}));

const updateSharedGameForOwner = vi.fn();
const deleteSharedGameForOwner = vi.fn();
vi.mock('@/lib/mobile-api/shared-game-writes', async () => ({
  updateSharedGameForOwner: (...args: unknown[]) => updateSharedGameForOwner(...args),
  deleteSharedGameForOwner: (...args: unknown[]) => deleteSharedGameForOwner(...args),
  // The real mapping of a write's outcome to a status, so these tests see what the app does.
  sharedGameWriteResponse: (
    await vi.importActual<typeof import('@/lib/mobile-api/shared-game-writes')>(
      '@/lib/mobile-api/shared-game-writes'
    )
  ).sharedGameWriteResponse,
}));

const ID = '33333333-3333-4333-8333-333333333333';
const params = { params: Promise.resolve({ id: ID }) };
const request = (method: string, body?: unknown, query = '') =>
  new Request(`http://localhost/api/mobile/v1/games/shared/${ID}${query}`, {
    method,
    headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });

const refusal = () => ({
  ok: false,
  response: Response.json({ error: 'unauthorized' }, { status: 401 }),
});

beforeEach(() => {
  authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
  userHasProfile.mockReset().mockResolvedValue(true);
});

describe('GET /api/mobile/v1/games/shared/[id]', () => {
  beforeEach(() => {
    getMobileSharedGame.mockReset().mockResolvedValue({ id: ID, title: 'A game' });
  });

  it('answers the game the member may be shown, in the locale asked for', async () => {
    const response = await GET(request('GET', undefined, '?locale=ja'), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ id: ID, title: 'A game' });
    expect(getMobileSharedGame).toHaveBeenCalledWith('u1', ID, 'normalised:ja');
  });

  it('answers 404 notFound for a game the member may not be shown, whatever the reason', async () => {
    getMobileSharedGame.mockResolvedValueOnce(undefined);

    const response = await GET(request('GET'), params);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });

  it('answers the guard’s refusal as is, and 403 profileRequired without a username', async () => {
    authorizeMobileRequest.mockResolvedValueOnce(refusal());
    expect((await GET(request('GET'), params)).status).toBe(401);

    userHasProfile.mockResolvedValueOnce(false);
    const response = await GET(request('GET'), params);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(getMobileSharedGame).not.toHaveBeenCalled();
  });

  it('answers 503 when the game cannot be read', async () => {
    getMobileSharedGame.mockRejectedValueOnce(new Error('db down'));

    expect((await GET(request('GET'), params)).status).toBe(503);
  });
});

describe('PATCH /api/mobile/v1/games/shared/[id]', () => {
  beforeEach(() => {
    updateSharedGameForOwner.mockReset().mockResolvedValue({ success: true });
  });

  it("passes the member's title and description, and nothing else, to the owner's edit", async () => {
    const response = await PATCH(
      request('PATCH', { title: 'New', description: null, authorId: 'u2' }),
      params
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(updateSharedGameForOwner).toHaveBeenCalledWith('u1', ID, {
      title: 'New',
      description: null,
    });
  });

  it.each([
    ['notFound', 404],
    ['invalid_title', 422],
  ])('answers the edit error %s with %i', async (error, status) => {
    afterCallbacks.length = 0;
    updateSharedGameForOwner.mockResolvedValueOnce({ error });

    const response = await PATCH(request('PATCH', { title: 'New' }), params);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
    expect(afterCallbacks).toHaveLength(0);
  });

  it('sends the edited text to the text check once the response is out', async () => {
    afterCallbacks.length = 0;
    checkGameTextNow.mockReset();
    await PATCH(request('PATCH', { title: 'New' }), params);

    expect(checkGameTextNow).not.toHaveBeenCalled();
    for (const callback of afterCallbacks.splice(0)) await callback();
    expect(checkGameTextNow).toHaveBeenCalledWith(ID);
  });

  it.each(['not json', '[1]', 'null'])('answers 400 for the body %s', async (body) => {
    const response = await PATCH(request('PATCH', body), params);

    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_input' });
    expect(updateSharedGameForOwner).not.toHaveBeenCalled();
  });

  it('answers the guard’s refusal as is, writing nothing', async () => {
    authorizeMobileRequest.mockResolvedValueOnce(refusal());

    expect((await PATCH(request('PATCH', { title: 'New' }), params)).status).toBe(401);
    expect(updateSharedGameForOwner).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/mobile/v1/games/shared/[id]', () => {
  beforeEach(() => {
    deleteSharedGameForOwner.mockReset().mockResolvedValue({ success: true });
  });

  it("withdraws the member's game", async () => {
    const response = await DELETE(request('DELETE'), params);

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ success: true });
    expect(deleteSharedGameForOwner).toHaveBeenCalledWith('u1', ID);
  });

  it('answers 404 notFound for a game the member does not own', async () => {
    deleteSharedGameForOwner.mockResolvedValueOnce({ error: 'notFound' });

    const response = await DELETE(request('DELETE'), params);
    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ error: 'notFound' });
  });

  it('answers the guard’s refusal as is, writing nothing', async () => {
    authorizeMobileRequest.mockResolvedValueOnce(refusal());

    expect((await DELETE(request('DELETE'), params)).status).toBe(401);
    expect(deleteSharedGameForOwner).not.toHaveBeenCalled();
  });
});
