import type { RandomSource } from "../common/utils";

/**
 * Deterministic random source for tests (mulberry32): the same seed draws the
 * same sequence, so a test can call a generator twice and compare, and a
 * failing randomised case reproduces exactly.
 */
export function seededRng(seed: number): RandomSource {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
