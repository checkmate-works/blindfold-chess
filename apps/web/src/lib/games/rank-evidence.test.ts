import { describe, expect, it } from 'vitest';

import type { FinishedGameEvidence } from './guest-promotion';
import { buildRankEvidence } from './rank-evidence';

const WIN: FinishedGameEvidence = {
  result: 'win',
  playSettings: {
    boardVisibility: 'never',
    showOwnPieces: true,
    showOpponentPieces: true,
    pieceShapeMode: 'normal',
    pieceColors: 'normal',
    pawnHideMode: 'none',
  },
  changeLog: null,
  operationLogs: [],
  operationTotals: { peeks: 2, movePeeks: 0, undos: 1, invalidMoves: 0 },
  moveCount: 30,
  startingFen: undefined,
  setupPlies: undefined,
};

describe('buildRankEvidence', () => {
  it('describes a win in the shape the result report takes', () => {
    expect(buildRankEvidence(WIN)).toEqual({
      moveCount: 30,
      playSettings: WIN.playSettings,
      playSettingsLog: null,
      operationTotals: WIN.operationTotals,
      startingFen: null,
      setupPlies: null,
    });
  });

  it('sends nothing for a game that was not won', () => {
    expect(buildRankEvidence({ ...WIN, result: 'loss' })).toBeNull();
    expect(buildRankEvidence({ ...WIN, result: 'draw' })).toBeNull();
    expect(buildRankEvidence({ ...WIN, result: null })).toBeNull();
  });

  it('sends nothing without a settings snapshot or a peek ledger', () => {
    expect(buildRankEvidence({ ...WIN, playSettings: undefined })).toBeNull();
    expect(buildRankEvidence({ ...WIN, operationTotals: undefined })).toBeNull();
  });

  // An undo leaves a reveal anchored past the game's end; the server clamps
  // it back to the end so it still counts, which it can only do if it gets it.
  it('keeps a settings change anchored past the end of the game', () => {
    const changeLog = [
      { atMoveIndex: 34, key: 'boardVisibility', from: 'never', to: 'always' },
    ] as FinishedGameEvidence['changeLog'];

    expect(buildRankEvidence({ ...WIN, changeLog })?.playSettingsLog).toEqual(changeLog);
  });

  it('reports a custom start as given', () => {
    const evidence = buildRankEvidence({
      ...WIN,
      startingFen: '8/8/8/8/8/8/8/K6k w - - 0 1',
      setupPlies: 4,
    });
    expect(evidence?.startingFen).toBe('8/8/8/8/8/8/8/K6k w - - 0 1');
    expect(evidence?.setupPlies).toBe(4);
  });
});
