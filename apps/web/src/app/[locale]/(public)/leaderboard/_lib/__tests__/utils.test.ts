import { describe, expect, it } from 'vitest';

import { formatDurationLabel } from '../utils';

describe('formatDurationLabel', () => {
  it('returns seconds only when less than 60', () => {
    expect(formatDurationLabel(30)).toBe('30s');
  });

  it('returns 0s for zero', () => {
    expect(formatDurationLabel(0)).toBe('0s');
  });

  it('returns minutes and seconds when 60 or more', () => {
    expect(formatDurationLabel(90)).toBe('1m 30s');
  });

  it('returns minutes and 0s when exact minutes', () => {
    expect(formatDurationLabel(120)).toBe('2m 0s');
  });

  it('handles large values', () => {
    expect(formatDurationLabel(3661)).toBe('61m 1s');
  });

  // Edge cases
  it('returns exactly 1m 0s for 60 seconds (boundary)', () => {
    expect(formatDurationLabel(60)).toBe('1m 0s');
  });

  it('returns 59s for 59 seconds (just below boundary)', () => {
    expect(formatDurationLabel(59)).toBe('59s');
  });

  it('returns 1s for 1 second', () => {
    expect(formatDurationLabel(1)).toBe('1s');
  });

  it('handles fractional seconds below 60', () => {
    expect(formatDurationLabel(30.5)).toBe('30.5s');
  });

  it('handles negative values', () => {
    expect(formatDurationLabel(-1)).toBe('0s');
  });

  it('handles NaN input', () => {
    expect(formatDurationLabel(NaN)).toBe('0s');
  });

  it('handles Infinity input', () => {
    expect(formatDurationLabel(Infinity)).toBe('0s');
  });

  it('handles -Infinity input', () => {
    expect(formatDurationLabel(-Infinity)).toBe('0s');
  });
});
