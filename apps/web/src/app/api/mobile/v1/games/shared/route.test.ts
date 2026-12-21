import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

import { GET, POST } from './route';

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
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { publishGame: { action: 'publish_game' } },
}));

const publishGameForAuthor = vi.fn();
vi.mock('@/lib/games/publish-game-for-author', () => ({
  publishGameForAuthor: (...args: unknown[]) => publishGameForAuthor(...args),
}));

const listMobileSharedGames = vi.fn();
vi.mock('@/lib/mobile-api/shared-games', () => ({
  // Normalising the locale is the module's own (tested there); here it only marks what was read.
  mobileSharedGamesLocale: (value: string | null) => `normalised:${value}`,
  listMobileSharedGames: (...args: unknown[]) => listMobileSharedGames(...args),
}));

const GAME_ID = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';

const post = (body: unknown) =>
  POST(
    new Request('http://localhost/api/mobile/v1/games/shared', {
      method: 'POST',
      headers: { Authorization: 'Bearer t', 'Content-Type': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );

const BODY = {
  title: 'My game',
  description: 'A short note',
  moves: ['e4', 'e5'],
  startingFen: null,
  playerColor: 'white',
  result: 'win',
  engine: { kind: 'stockfish', skillLevel: 5 },
  operationLogs: [],
  operationTotals: { peeks: 0, movePeeks: 0, undos: 0, invalidMoves: 0 },
  playSettings: null,
  playSettingsLog: null,
};

describe('POST /api/mobile/v1/games/shared', () => {
  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    publishGameForAuthor.mockReset().mockResolvedValue({
      ok: true,
      id: GAME_ID,
      grantedRanks: [{ slug: '1kyu', level: 1, color: null }],
    });
  });

  it('publishes a member’s game under their id and answers 201 with the granted rank slugs', async () => {
    const response = await post(BODY);

    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ id: GAME_ID, grantedRanks: ['1kyu'] });
    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request), {
      rateLimit: { action: 'publish_game' },
    });
    expect(publishGameForAuthor).toHaveBeenCalledWith({
      authorId: 'u1',
      input: {
        title: 'My game',
        description: 'A short note',
        moves: ['e4', 'e5'],
        startingFen: null,
        setupPlies: null,
        playerColor: 'white',
        engineConfig: { kind: 'stockfish', skillLevel: 5 },
        result: 'win',
        operationLogs: [],
        operationTotals: BODY.operationTotals,
        playSettings: null,
        playSettingsLog: null,
      },
    });
  });

  it("sends the new game's text to the text check once the response is out", async () => {
    afterCallbacks.length = 0;
    await post(BODY);

    expect(checkGameTextNow).not.toHaveBeenCalled();
    for (const callback of afterCallbacks.splice(0)) await callback();
    expect(checkGameTextNow).toHaveBeenCalledWith(GAME_ID);
  });

  const publishedInput = () =>
    (publishGameForAuthor.mock.calls[0]![0] as { input: Record<string, unknown> }).input;

  it('passes on how many leading moves were set up before the game (an opening, a PGN)', async () => {
    await post({ ...BODY, setupPlies: 2 });

    expect(publishedInput().setupPlies).toBe(2);
  });

  it('leaves an out-of-range setup prefix to the shared core, which drops it without an error', async () => {
    await post({ ...BODY, setupPlies: 5 });

    expect(publishedInput().setupPlies).toBe(5);
  });

  it.each(['2', true, { plies: 2 }, null])(
    'passes a setup prefix that is not a number (%o) as none',
    async (setupPlies) => {
      await post({ ...BODY, setupPlies });

      expect(publishedInput().setupPlies).toBeNull();
    }
  );

  it('passes no setup prefix when the request leaves it out', async () => {
    await post(BODY);

    expect(publishedInput().setupPlies).toBeNull();
  });

  it('never passes on undone moves, which the app does not keep', async () => {
    await post({ ...BODY, undoneLogs: [{ san: 'e4' }] });

    expect(publishedInput()).not.toHaveProperty('undoneLogs');
  });

  it('answers the guard’s response for a request it refuses', async () => {
    authorizeMobileRequest.mockResolvedValueOnce({
      ok: false,
      response: new Response(JSON.stringify({ error: 'unauthorized' }), { status: 401 }),
    });

    expect((await post(BODY)).status).toBe(401);
    expect(publishGameForAuthor).not.toHaveBeenCalled();
  });

  it('refuses a signed-in user with no profile yet: publishing is for registered members', async () => {
    userHasProfile.mockResolvedValueOnce(false);

    const response = await post(BODY);
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(publishGameForAuthor).not.toHaveBeenCalled();
  });

  it('answers 400 for a body that is not a JSON object', async () => {
    const response = await post('not json');
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid_input' });
  });

  it.each([{ kind: 'maia', rating: 1500 }, null])(
    'refuses an engine other than Stockfish (%o) with 422',
    async (engine) => {
      const response = await post({ ...BODY, engine });
      expect(response.status).toBe(422);
      expect(await response.json()).toEqual({ error: 'invalid_engine' });
      expect(publishGameForAuthor).not.toHaveBeenCalled();
    }
  );

  it.each([
    [TERMS_ACCEPTANCE_REQUIRED_ERROR, 403],
    ['forbidden', 403],
    [OBJECTIONABLE_CONTENT_ERROR, 422],
    ['illegal_moves', 422],
    ['invalid_title', 422],
  ])('answers the publish error %s with %i', async (error, status) => {
    publishGameForAuthor.mockResolvedValueOnce({ ok: false, error });

    const response = await post(BODY);
    expect(response.status).toBe(status);
    expect(await response.json()).toEqual({ error });
  });
});

describe('GET /api/mobile/v1/games/shared', () => {
  const PAGE = { games: [], page: 2, hasMore: false };
  const get = (query = '') =>
    GET(
      new Request(`http://localhost/api/mobile/v1/games/shared${query}`, {
        headers: { Authorization: 'Bearer t' },
      })
    );

  beforeEach(() => {
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
    userHasProfile.mockReset().mockResolvedValue(true);
    listMobileSharedGames.mockReset().mockResolvedValue(PAGE);
  });

  it('answers the page for the sort, page and locale asked for', async () => {
    const response = await get('?sort=strong&page=2&locale=ja');

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(PAGE);
    expect(listMobileSharedGames).toHaveBeenCalledWith('u1', {
      sort: 'strong',
      page: 2,
      locale: 'normalised:ja',
    });
  });

  it('reads a missing or unknown sort and page as the newest first page', async () => {
    await get('?sort=popular&page=x');

    expect(listMobileSharedGames).toHaveBeenCalledWith('u1', {
      sort: 'new',
      page: 1,
      locale: 'normalised:null',
    });
  });

  it('answers the guard’s refusal as is, reading nothing', async () => {
    authorizeMobileRequest.mockResolvedValueOnce({
      ok: false,
      response: Response.json({ error: 'unauthorized' }, { status: 401 }),
    });

    expect((await get()).status).toBe(401);
    expect(listMobileSharedGames).not.toHaveBeenCalled();
  });

  it('refuses a member without a username with 403 profileRequired', async () => {
    userHasProfile.mockResolvedValueOnce(false);

    const response = await get();
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'profileRequired' });
    expect(listMobileSharedGames).not.toHaveBeenCalled();
  });

  it('answers 503 when the list cannot be read (the blocks included)', async () => {
    listMobileSharedGames.mockRejectedValueOnce(new Error('db down'));

    expect((await get()).status).toBe(503);
  });

  it('reads with the plain guard, not the publish rate limit', async () => {
    await get();

    expect(authorizeMobileRequest).toHaveBeenCalledWith(expect.any(Request));
  });
});
