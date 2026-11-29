import { describe, expect, it } from 'vitest';

import { parseRepertoireCheckParams } from './check-url';

describe('parseRepertoireCheckParams startingFen', () => {
  it('keeps a valid FEN', () => {
    const fen = '8/8/1K6/2Q5/4k3/8/8/8 w - - 0 1';
    expect(parseRepertoireCheckParams({ fen }).startingFen).toBe(fen);
  });

  it('repairs a FEN whose spaces arrived as literal "+"', () => {
    expect(parseRepertoireCheckParams({ fen: '8/8/1K6/2Q5/4k3/8/8/8+w+-+-+0+1' }).startingFen).toBe(
      '8/8/1K6/2Q5/4k3/8/8/8 w - - 0 1'
    );
  });

  it('drops a FEN chess.js rejects', () => {
    expect(parseRepertoireCheckParams({ fen: 'garbage' }).startingFen).toBeUndefined();
  });

  it('is undefined when the param is absent', () => {
    expect(parseRepertoireCheckParams({}).startingFen).toBeUndefined();
  });
});
