import { describe, expect, it } from 'vitest';

import { readRecallPgn } from './read-recall-pgn';

const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

describe('readRecallPgn', () => {
  it('reads plain moves', () => {
    expect(readRecallPgn('1. e4 e5 2. Nf3', undefined)?.moves).toEqual(['e4', 'e5', 'Nf3']);
  });

  it('skips headers, comments, variations, annotations and the result', () => {
    const pgn = '[Event "Club"]\n\n1. e4 {best by test} e5 (1... c5) 2. Nf3 $1 1-0';
    expect(readRecallPgn(pgn, undefined)?.moves).toEqual(['e4', 'e5', 'Nf3']);
  });

  it.each(['1.. e5 2. Nf3', '1... e5 2. Nf3', '[Event "Club"]\n\n1... e5 2. Nf3'])(
    'plays %j from the position the link names',
    (pgn) => {
      expect(readRecallPgn(pgn, AFTER_E4)).toEqual({
        moves: ['e5', 'Nf3'],
        startingFen: AFTER_E4,
      });
    }
  );

  it("plays from the PGN's own position when it has one", () => {
    const pgn = `[SetUp "1"]\n[FEN "${AFTER_E4}"]\n\n1... e5`;
    expect(readRecallPgn(pgn, undefined)).toEqual({ moves: ['e5'], startingFen: AFTER_E4 });
  });

  it.each(['', '1. e4 e5 2. Ke3', 'not a game'])('is null for %j', (pgn) => {
    expect(readRecallPgn(pgn, undefined)).toBeNull();
  });
});
