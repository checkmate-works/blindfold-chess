import { describe, expect, it } from 'vitest';

import { POST_TEXT_WAITING_THRESHOLDS, usageLevel, waitingAge } from './display';

const NOW = new Date('2030-01-02T12:00:00Z');
const minutesAgo = (minutes: number) => new Date(NOW.getTime() - minutes * 60_000);

describe('waitingAge', () => {
  it.each([
    [0, '0m', 'neutral'],
    [29, '29m', 'neutral'],
    [30, '30m', 'caution'],
    [119, '1h 59m', 'caution'],
    [120, '2h 0m', 'danger'],
    [26 * 60 + 5, '1d 2h', 'danger'],
  ])('%i minutes reads %s (%s)', (minutes, label, variant) => {
    expect(waitingAge(minutesAgo(minutes), NOW, POST_TEXT_WAITING_THRESHOLDS)).toEqual({
      label,
      variant,
    });
  });

  it('reads a time slightly ahead of now (clock skew) as zero', () => {
    expect(waitingAge(minutesAgo(-3), NOW, POST_TEXT_WAITING_THRESHOLDS).label).toBe('0m');
  });
});

describe('usageLevel', () => {
  it.each([
    [0, 6666, '0 / 6,666 (0%)', 'neutral'],
    [3332, 6666, '3,332 / 6,666 (49%)', 'neutral'],
    [3333, 6666, '3,333 / 6,666 (50%)', 'caution'],
    [6666, 6666, '6,666 / 6,666 (100%)', 'danger'],
  ])('%i of %i reads %s (%s)', (used, cap, label, variant) => {
    expect(usageLevel(used, cap)).toEqual({ label, variant });
  });
});
