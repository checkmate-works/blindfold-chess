import { beforeEach, describe, expect, it, vi } from 'vitest';

import { userHasProfile } from '@/lib/__mocks__/auth';
import { TERMS_ACCEPTANCE_REQUIRED_ERROR } from '@/lib/legal/terms';
import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';
import { OBJECTIONABLE_CONTENT_ERROR } from '@/lib/validations/content';

import { POST } from './route';

vi.mock('@/lib/auth');
vi.mock('@/lib/mobile-api/auth');
vi.mock('@/lib/security/rate-limit', () => ({
  RATE_LIMITS: { publishGame: { action: 'publish_game' } },
}));

const publishGameForAuthor = vi.fn();
vi.mock('@/lib/games/publish-game-for-author', () => ({
  publishGameForAuthor: (...args: unknown[]) => publishGameForAuthor(...args),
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

  it('never passes on a setup prefix or undone moves, which the app does not keep', async () => {
    await post({ ...BODY, setupPlies: 2, undoneLogs: [{ san: 'e4' }] });

    const { input } = publishGameForAuthor.mock.calls[0]![0] as { input: object };
    expect(input).not.toHaveProperty('setupPlies');
    expect(input).not.toHaveProperty('undoneLogs');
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
