import { describe, expect, it, vi } from 'vitest';

import { percentOf } from './platform-stats';

// The module's query imports `@/lib/db`, which builds a database client on
// import.
vi.mock('@/lib/db', () => ({ db: {}, challengeAttempts: {} }));

describe('percentOf', () => {
  it('formats a share with one decimal', () => {
    expect(percentOf(1, 3)).toBe('33.3%');
    expect(percentOf(5, 5)).toBe('100.0%');
    expect(percentOf(0, 4)).toBe('0.0%');
  });

  it('has no share of nothing', () => {
    expect(percentOf(0, 0)).toBeNull();
  });
});
