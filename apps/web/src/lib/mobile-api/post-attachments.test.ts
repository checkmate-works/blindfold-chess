import { describe, expect, it } from 'vitest';

import { toMobilePostAttachments } from './post-attachments';

const FEN = 'r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R w KQkq - 2 3';

describe('toMobilePostAttachments', () => {
  it('sends nothing for a post without attachments', () => {
    expect(toMobilePostAttachments({ hasUnsendable: false })).toBeUndefined();
  });

  it('sends an attached position as its FEN', () => {
    expect(toMobilePostAttachments({ fen: FEN, hasUnsendable: false })).toEqual({
      position: { fen: FEN },
      hasOther: false,
    });
  });

  it('does not send a position that does not parse', () => {
    expect(toMobilePostAttachments({ fen: 'not a position', hasUnsendable: false })).toEqual({
      hasOther: true,
    });
  });

  it("sends a game's moves and none of the text around them", () => {
    const pgn = [
      '[Event "Come to my site example.test"]',
      '[White "Someone rude"]',
      '[Black "Someone else"]',
      '',
      '1. e4 {visit example.test} e5 (1... c5 {or this}) 2. Nf3 Nc6 *',
    ].join('\n');

    const sent = toMobilePostAttachments({ pgn, hasUnsendable: false });

    expect(sent).toEqual({
      game: { startingFen: null, moves: ['e4', 'e5', 'Nf3', 'Nc6'] },
      hasOther: false,
    });
    expect(JSON.stringify(sent)).not.toContain('example.test');
    expect(JSON.stringify(sent)).not.toContain('Someone');
  });

  it('sends the position a game starts from when it is not the standard one', () => {
    const pgn = ['[SetUp "1"]', `[FEN "${FEN}"]`, '', '3. Bb5 a6 *'].join('\n');

    expect(toMobilePostAttachments({ pgn, hasUnsendable: false })).toEqual({
      game: { startingFen: FEN, moves: ['Bb5', 'a6'] },
      hasOther: false,
    });
  });

  it('does not send a game that does not replay', () => {
    expect(toMobilePostAttachments({ pgn: '1. e4 e5 2. Ke3 *', hasUnsendable: false })).toEqual({
      hasOther: true,
    });
  });

  it('says only that there is more for an image, a video or an embed', () => {
    expect(toMobilePostAttachments({ hasUnsendable: true })).toEqual({ hasOther: true });
  });
});
