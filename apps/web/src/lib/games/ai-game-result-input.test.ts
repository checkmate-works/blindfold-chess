import { describe, expect, it } from 'vitest';

import { parseAiGameResultReport } from './ai-game-result-input';

const valid = {
  gameId: '3f2c1b9e-8a4d-4c6f-9b1a-2d3e4f5a6b7c',
  result: 'win',
  engine: { kind: 'stockfish', skillLevel: 5 },
  playerMoveCount: 30,
  aidedMoveCount: 4,
};

describe('parseAiGameResultReport', () => {
  it('accepts a well-formed report', () => {
    expect(parseAiGameResultReport(valid)).toEqual({ ...valid, rankEvidence: null });
  });

  it('rejects a payload that cannot be a game', () => {
    expect(parseAiGameResultReport(null)).toBeNull();
    expect(parseAiGameResultReport({ ...valid, gameId: '1795721643277' })).toBeNull();
    expect(parseAiGameResultReport({ ...valid, result: 'resigned' })).toBeNull();
    expect(parseAiGameResultReport({ ...valid, engine: { kind: 'stockfish' } })).toBeNull();
    expect(parseAiGameResultReport({ ...valid, engine: { kind: 'leela', rating: 1 } })).toBeNull();
  });

  it('clamps aided moves to the move count', () => {
    expect(parseAiGameResultReport({ ...valid, aidedMoveCount: 99 })?.aidedMoveCount).toBe(30);
    expect(parseAiGameResultReport({ ...valid, aidedMoveCount: -3 })?.aidedMoveCount).toBe(0);
  });

  it('reads unusable counts as zero moves', () => {
    const report = parseAiGameResultReport({ ...valid, playerMoveCount: 'many' });
    expect(report?.playerMoveCount).toBe(0);
    expect(report?.aidedMoveCount).toBe(0);
  });

  describe('rankEvidence', () => {
    const evidence = {
      moveCount: 61,
      playSettings: {
        boardVisibility: 'never',
        showOwnPieces: true,
        showOpponentPieces: true,
        pieceShapeMode: 'normal',
        pieceColors: 'normal',
        pawnHideMode: 'none',
      },
      playSettingsLog: [{ atMoveIndex: 20, key: 'boardVisibility', to: 'peek' }],
      operationTotals: { peeks: 2, movePeeks: 1, undos: 0, invalidMoves: 3 },
    };

    it("keeps a win's evidence, checked", () => {
      expect(parseAiGameResultReport({ ...valid, rankEvidence: evidence })?.rankEvidence).toEqual({
        playSettings: evidence.playSettings,
        playSettingsLog: evidence.playSettingsLog,
        operationTotals: evidence.operationTotals,
        startingFen: null,
        setupPlies: null,
      });
    });

    it('drops the evidence of a game that was not won', () => {
      expect(
        parseAiGameResultReport({ ...valid, result: 'draw', rankEvidence: evidence })?.rankEvidence
      ).toBeNull();
    });

    it('drops unusable evidence but keeps the report for its Exp', () => {
      const withoutCount = parseAiGameResultReport({
        ...valid,
        rankEvidence: { ...evidence, moveCount: 'lots' },
      });
      expect(withoutCount?.playerMoveCount).toBe(30);
      expect(withoutCount?.rankEvidence).toBeNull();
      expect(
        parseAiGameResultReport({ ...valid, rankEvidence: { ...evidence, operationTotals: null } })
          ?.rankEvidence
      ).toBeNull();
    });

    it('keeps a settings change anchored past the end of the game, at its last move', () => {
      const report = parseAiGameResultReport({
        ...valid,
        rankEvidence: {
          ...evidence,
          playSettingsLog: [{ atMoveIndex: 62, key: 'boardVisibility', to: 'always' }],
        },
      });
      expect(report?.rankEvidence?.playSettingsLog).toEqual([
        { atMoveIndex: 61, key: 'boardVisibility', to: 'always' },
      ]);
    });
  });
});
