import { describe, expect, it } from 'vitest';

import { finalFenOf } from './final-fen';

describe('finalFenOf', () => {
  const ENDGAME = '8/8/8/8/8/8/4P3/K6k w - - 0 1';

  it('is the position after the last move, from the standard or a set-up start', () => {
    expect(finalFenOf({ moves: ['e4', 'e5'], startingFen: null })).toMatch(
      /^rnbqkbnr\/pppp1ppp\/8\/4p3\/4P3\/8\/PPPP1PPP\/RNBQKBNR w /
    );
    expect(finalFenOf({ moves: ['e4'], startingFen: ENDGAME })).toMatch(/^8\/8\/8\/8\/4P3\//);
    expect(finalFenOf({ moves: [], startingFen: ENDGAME })).toBe(ENDGAME);
  });

  it('is nothing for a game that cannot be replayed to its end', () => {
    expect(finalFenOf({ moves: ['e4', 'e4'], startingFen: null })).toBeUndefined();
    expect(finalFenOf({ moves: ['e4'], startingFen: 'not a position' })).toBeUndefined();
  });
});
