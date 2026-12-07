import { beforeEach, describe, expect, it, vi } from 'vitest';

import { authorizeMobileRequest } from '@/lib/mobile-api/__mocks__/auth';

import { POST } from './route';

vi.mock('@/lib/mobile-api/auth');

// The route reads `RATE_LIMITS` from the real module; importing it loads
// `@/lib/db`, so the database is stubbed as well.
vi.mock('@/lib/db', () => ({ db: {} }));
vi.mock('@/lib/security/rate-limit', async (importActual) => importActual());

const saveAiGameResult = vi.fn();
vi.mock('@/lib/db/save-game-result', () => ({
  saveAiGameResult: (...args: unknown[]) => saveAiGameResult(...args),
}));
const evaluateRanksAfterCreate = vi.fn();
vi.mock('@/lib/db/rank-evaluation', () => ({
  evaluateRanksAfterCreate: (...args: unknown[]) => evaluateRanksAfterCreate(...args),
}));

const post = (body: unknown) =>
  POST(
    new Request('http://localhost/api/mobile/v1/games/results', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer t',
        'Content-Type': 'application/json',
        'X-Time-Zone': 'Asia/Tokyo',
      },
      body: JSON.stringify(body),
    })
  );

const EXP = { earnedExp: 12, totalExp: 112, level: 2 };

const report = {
  gameId: '3f2c1b9e-8a4d-4c6f-9b1a-2d3e4f5a6b7c',
  result: 'win',
  engine: { kind: 'stockfish', skillLevel: 5 },
  playerMoveCount: 30,
  aidedMoveCount: 2,
};

const rankEvidence = {
  moveCount: 59,
  playSettings: {
    boardVisibility: 'peek',
    showOwnPieces: true,
    showOpponentPieces: true,
    pieceShapeMode: 'normal',
    pieceColors: 'normal',
    pawnHideMode: 'none',
  },
  playSettingsLog: null,
  operationTotals: { peeks: 1, movePeeks: 1, undos: 0, invalidMoves: 0 },
};

describe('POST /api/mobile/v1/games/results', () => {
  beforeEach(() => {
    saveAiGameResult.mockReset().mockResolvedValue({ exp: EXP, recordedGameWin: false });
    evaluateRanksAfterCreate.mockReset().mockResolvedValue([]);
    authorizeMobileRequest.mockReset().mockResolvedValue({ ok: true, user: { id: 'u1' } });
  });

  it('grants Exp for an ordinary game without evaluating ranks', async () => {
    const response = await post({ ...report, result: 'loss' });

    expect(await response.json()).toEqual({ success: true, exp: EXP, grantedRanks: [] });
    expect(saveAiGameResult).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u1',
        result: 'loss',
        rankEvidence: null,
        activityTimeZone: 'Asia/Tokyo',
      })
    );
    expect(evaluateRanksAfterCreate).not.toHaveBeenCalled();
  });

  it("passes a win's evidence on and answers the ranks it granted", async () => {
    saveAiGameResult.mockResolvedValue({ exp: EXP, recordedGameWin: true });
    evaluateRanksAfterCreate.mockResolvedValue([{ slug: '1kyu', level: 100, color: '#000' }]);

    const response = await post({ ...report, rankEvidence });

    expect(await response.json()).toEqual({ success: true, exp: EXP, grantedRanks: ['1kyu'] });
    expect(saveAiGameResult).toHaveBeenCalledWith(
      expect.objectContaining({
        rankEvidence: expect.objectContaining({ playSettings: rankEvidence.playSettings }),
      })
    );
    expect(evaluateRanksAfterCreate).toHaveBeenCalledWith('u1', expect.any(String));
  });

  it('refuses a Maia report', async () => {
    const response = await post({ ...report, engine: { kind: 'maia', rating: 1500 } });

    expect(response.status).toBe(400);
    expect(saveAiGameResult).not.toHaveBeenCalled();
  });

  it('records nothing for a game with no player moves', async () => {
    const response = await post({ ...report, playerMoveCount: 0, rankEvidence });

    expect(await response.json()).toEqual({ success: true });
    expect(saveAiGameResult).not.toHaveBeenCalled();
  });
});
