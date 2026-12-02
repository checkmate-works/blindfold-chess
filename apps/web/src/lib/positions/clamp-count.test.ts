import { describe, expect, it } from 'vitest';

import { clampCount } from './clamp-count';

describe('clampCount', () => {
  it('keeps a whole number already within [0, max]', () => {
    expect(clampCount(0, 10)).toBe(0);
    expect(clampCount(7, 10)).toBe(7);
    expect(clampCount(10, 10)).toBe(10);
  });

  it('raises a negative count to 0', () => {
    expect(clampCount(-1, 10)).toBe(0);
    expect(clampCount(-1e9, 10)).toBe(0);
  });

  it('caps a count above max at max', () => {
    expect(clampCount(11, 10)).toBe(10);
    expect(clampCount(1e9, 10)).toBe(10);
  });

  it('rounds a fractional count to the nearest whole number', () => {
    expect(clampCount(2.4, 10)).toBe(2);
    expect(clampCount(2.5, 10)).toBe(3);
    expect(clampCount(9.6, 10)).toBe(10);
    expect(clampCount(10.4, 10)).toBe(10);
  });

  it('treats NaN as 0', () => {
    expect(clampCount(Number.NaN, 10)).toBe(0);
  });

  it('treats Infinity and -Infinity as 0 rather than max', () => {
    expect(clampCount(Number.POSITIVE_INFINITY, 10)).toBe(0);
    expect(clampCount(Number.NEGATIVE_INFINITY, 10)).toBe(0);
  });
});
