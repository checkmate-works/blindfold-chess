import { describe, expect, it } from 'vitest';

import { EVAL_SCORE_LIMIT } from '@/lib/games/analysis/types';

import { formatEval } from './ReviewMomentFacts';

describe('formatEval', () => {
  it('writes pawns with a sign', () => {
    expect(formatEval(30)).toBe('+0.3');
    expect(formatEval(-170)).toBe('-1.7');
  });

  it('writes an evaluation that rounds to zero without a sign', () => {
    expect([0, 3, -3].map(formatEval)).toEqual(['0.0', '0.0', '0.0']);
  });

  it('writes a score at the limit as a mate', () => {
    expect(formatEval(EVAL_SCORE_LIMIT)).toBe('+M');
    expect(formatEval(-EVAL_SCORE_LIMIT)).toBe('-M');
  });
});
