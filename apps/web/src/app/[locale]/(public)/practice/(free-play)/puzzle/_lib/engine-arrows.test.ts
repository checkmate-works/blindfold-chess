import { describe, expect, it } from 'vitest';

import type { AnalyzedMove } from '@/lib/engines/stockfish/create-position-analyzer';

import { engineArrows } from './engine-arrows';

const WHITE = '4k3/P7/8/8/8/8/4P3/4K3 w - - 0 1';
const move = (from: string, to: string, score: number, mate?: number) =>
  ({ san: `${from}${to}`, from, to, score, mate, depth: 18, continuation: [] }) as AnalyzedMove;

describe('engineArrows', () => {
  it('draws the best move green on top, and one close to it blue', () => {
    expect(engineArrows(WHITE, [move('e2', 'e4', 40), move('e2', 'e3', 30)])?.arrows).toEqual([
      { from: 'e2', to: 'e3', color: 'blue' },
      { from: 'e2', to: 'e4', color: 'green' },
    ]);
  });

  it('draws no arrow for a clearly worse move', () => {
    const arrows = engineArrows(WHITE, [move('e2', 'e4', 10000, 1), move('e2', 'e3', 900)])?.arrows;
    expect(arrows).toEqual([{ from: 'e2', to: 'e4', color: 'green' }]);
  });

  it('draws promotions to different pieces once', () => {
    const arrows = engineArrows(WHITE, [move('a7', 'a8', 900), move('a7', 'a8', 880)])?.arrows;
    expect(arrows).toEqual([{ from: 'a7', to: 'a8', color: 'green' }]);
  });

  it('draws nothing without candidates', () => {
    expect(engineArrows(WHITE, null)).toBeNull();
    expect(engineArrows(WHITE, 'checkmate')).toBeNull();
  });
});
