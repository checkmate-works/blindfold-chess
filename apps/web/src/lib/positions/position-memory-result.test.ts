import { beforeEach, describe, expect, it, vi } from 'vitest';

import { savePositionMemoryResultForUser } from './position-memory-result';

const saveFreePlayResult = vi.fn();
vi.mock('@/lib/db/save-free-play-result', () => ({
  saveFreePlayResult: (input: unknown) => saveFreePlayResult(input),
}));

const save = (correctCount: number, mistakes = 0) =>
  savePositionMemoryResultForUser('user-1', { correctCount, mistakes }, 'Asia/Tokyo');

const recorded = () => saveFreePlayResult.mock.calls.at(-1)?.[0];

describe('savePositionMemoryResultForUser', () => {
  beforeEach(() => {
    saveFreePlayResult.mockReset().mockResolvedValue({ expEventId: 'exp-1' });
  });

  it('caps the correct-piece count at the 32 pieces a position can hold', async () => {
    await expect(save(1e9)).resolves.toEqual({ expEventId: 'exp-1' });
    expect(recorded()).toEqual({
      userId: 'user-1',
      menuType: 'position_memory',
      correctCount: 32,
      mistakes: 0,
      activityTimeZone: 'Asia/Tokyo',
    });
    await save(32);
    expect(recorded()).toMatchObject({ correctCount: 32 });
  });

  it('caps the mistakes and rounds fractional counts', async () => {
    await save(10.6, 1e9);
    expect(recorded()).toMatchObject({ correctCount: 11, mistakes: 1000 });
  });

  it('records nothing for a run with no correct piece', async () => {
    await expect(save(0, 5)).resolves.toEqual({});
    await expect(save(-3)).resolves.toEqual({});
    await expect(save(Number.NaN)).resolves.toEqual({});
    expect(saveFreePlayResult).not.toHaveBeenCalled();
  });
});
