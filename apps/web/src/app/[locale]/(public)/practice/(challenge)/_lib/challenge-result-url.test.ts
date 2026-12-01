import { describe, expect, it } from 'vitest';

import { challengeResultUrl } from './challenge-result-url';

describe('challengeResultUrl', () => {
  it('builds /<locale>/practice/<slug>/result with the params as the query string', () => {
    expect(challengeResultUrl('en', 'square-colors', { score: '3', total: '5' })).toBe(
      '/en/practice/square-colors/result?score=3&total=5'
    );
  });

  it('keeps the parameters in the order the screen listed them', () => {
    expect(
      challengeResultUrl('ja', 'legal-moves', {
        time: '12',
        score: '4',
        piece: 'knight',
        total: '6',
      })
    ).toBe('/ja/practice/legal-moves/result?time=12&score=4&piece=knight&total=6');
  });

  it('stringifies numbers the same way as Number#toString', () => {
    const score = 7;
    const time = 12.5;
    expect(challengeResultUrl('en', 'quadrants', { score, time })).toBe(
      `/en/practice/quadrants/result?score=${score.toString()}&time=${time.toString()}`
    );
  });

  it('encodes values exactly as URLSearchParams does, including pre-encoded JSON', () => {
    const data = encodeURIComponent(JSON.stringify([{ s: 'a1', e: 'h8', ok: true }]));
    const expected = new URLSearchParams();
    expected.set('data', data);
    expected.set('mode', 'standard');

    expect(challengeResultUrl('en', 'route-planner', { data, mode: 'standard' })).toBe(
      `/en/practice/route-planner/result?${expected.toString()}`
    );
  });

  it('keeps the trailing ? when there are no params', () => {
    expect(challengeResultUrl('en', 'diagonal-quiz', {})).toBe(
      '/en/practice/diagonal-quiz/result?'
    );
  });
});
