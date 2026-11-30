import { describe, expect, it } from 'vitest';

import { engineApproxElo } from './strength';

describe('engineApproxElo', () => {
  it('passes a Maia rating through unchanged (already an Elo)', () => {
    expect(engineApproxElo({ kind: 'maia', rating: 1600 })).toBe(1600);
    expect(engineApproxElo({ kind: 'maia', rating: 600 })).toBe(600);
    expect(engineApproxElo({ kind: 'maia', rating: 2600 })).toBe(2600);
  });

  it('maps a Stockfish skill level via the engine-configured Elo curve', () => {
    // Mirrors getEloForSkillLevel: 1320 + (level - 1) * 100, and 3190 at full strength.
    expect(engineApproxElo({ kind: 'stockfish', skillLevel: 1 })).toBe(1320);
    expect(engineApproxElo({ kind: 'stockfish', skillLevel: 5 })).toBe(1720);
    expect(engineApproxElo({ kind: 'stockfish', skillLevel: 19 })).toBe(3120);
    expect(engineApproxElo({ kind: 'stockfish', skillLevel: 20 })).toBe(3190);
  });

  it('increases monotonically with Stockfish skill level', () => {
    const lo = engineApproxElo({ kind: 'stockfish', skillLevel: 3 });
    const hi = engineApproxElo({ kind: 'stockfish', skillLevel: 10 });
    expect(hi).toBeGreaterThan(lo);
  });
});
