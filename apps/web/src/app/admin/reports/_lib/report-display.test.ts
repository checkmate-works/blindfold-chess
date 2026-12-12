import { describe, expect, it } from 'vitest';

import { reportAge, snapshotSummary } from './report-display';

const now = new Date('2026-12-06T12:00:00Z');
const hoursAgo = (h: number) => new Date(now.getTime() - h * 3_600_000);

describe('reportAge', () => {
  it('is neutral while there are more than four hours left of the 24', () => {
    expect(reportAge(hoursAgo(19.9), now)).toEqual({ hours: 19, label: '19h', variant: 'neutral' });
  });

  it('turns caution at 20 hours', () => {
    expect(reportAge(hoursAgo(20), now).variant).toBe('caution');
  });

  it('turns danger once 24 hours have passed, and counts days', () => {
    expect(reportAge(hoursAgo(26), now)).toEqual({ hours: 26, label: '1d 2h', variant: 'danger' });
  });
});

describe('snapshotSummary', () => {
  it('joins title and body, and falls back when both are empty', () => {
    expect(snapshotSummary({ title: 'Italian', body: 'bad words' })).toBe('Italian — bad words');
    expect(snapshotSummary({ title: null, body: null })).toBe('(no text)');
  });
});
