import { describe, expect, it } from 'vitest';

import { parseFenUrlParam } from './fen-url-param';

describe('parseFenUrlParam', () => {
  it('returns undefined for a missing or empty param', () => {
    expect(parseFenUrlParam(null)).toBeUndefined();
    expect(parseFenUrlParam(undefined)).toBeUndefined();
    expect(parseFenUrlParam('')).toBeUndefined();
  });

  it('returns a valid FEN unchanged', () => {
    const fen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
    expect(parseFenUrlParam(fen)).toBe(fen);
  });

  it('repairs a FEN whose spaces arrived as literal "+"', () => {
    // `fen=8%2F8%2F1K6%2F2Q5%2F4k3%2F8%2F8%2F8%2Bw%2B-%2B-%2B0%2B1`, as a
    // production link carried it: the `+` survive URL decoding.
    const params = new URLSearchParams(
      'fen=8%2F8%2F1K6%2F2Q5%2F4k3%2F8%2F8%2F8%2Bw%2B-%2B-%2B0%2B1'
    );
    expect(params.get('fen')).toBe('8/8/1K6/2Q5/4k3/8/8/8+w+-+-+0+1');
    expect(parseFenUrlParam(params.get('fen'))).toBe('8/8/1K6/2Q5/4k3/8/8/8 w - - 0 1');
  });

  it('returns undefined for garbage', () => {
    expect(parseFenUrlParam('not-a-fen')).toBeUndefined();
    expect(parseFenUrlParam('+++')).toBeUndefined();
  });

  it('returns undefined for a well-formed but illegal position', () => {
    // Structurally fine, but no kings: chess.js rejects it.
    expect(parseFenUrlParam('8/8/8/8/8/8/8/8 w - - 0 1')).toBeUndefined();
  });
});
