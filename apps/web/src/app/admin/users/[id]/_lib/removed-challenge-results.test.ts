import { describe, expect, it, vi } from 'vitest';

import { pairRemovedResults } from './removed-challenge-results';

vi.mock('@/lib/db', async () => ({
  ...(await vi.importActual('@/lib/db/schema')),
  db: undefined,
}));

const row = (id: string, deletedAt: string) => ({
  id,
  menuType: 'coordinate',
  leaderboardKey: 'white',
  score: 42,
  incorrectAnswers: 1,
  timeTaken: 60,
  createdAt: new Date('2026-11-01T00:00:00Z'),
  deletedAt: new Date(deletedAt),
});

describe('pairRemovedResults', () => {
  it('takes the reason, the admin and the time from the latest removal entry', () => {
    const [result] = pairRemovedResults(
      [row('r1', '2026-11-20T00:00:00Z')],
      [
        {
          targetId: 'r1',
          reason: 'second',
          actorId: 'a2',
          createdAt: new Date('2026-11-21T00:00:00Z'),
        },
        {
          targetId: 'r1',
          reason: 'first',
          actorId: 'a1',
          createdAt: new Date('2026-11-20T00:00:00Z'),
        },
      ]
    );
    expect(result).toEqual({
      id: 'r1',
      menuType: 'coordinate',
      leaderboardKey: 'white',
      score: 42,
      incorrectAnswers: 1,
      timeTaken: 60,
      recordedAt: new Date('2026-11-01T00:00:00Z'),
      removedAt: new Date('2026-11-21T00:00:00Z'),
      reason: 'second',
      actorId: 'a2',
    });
  });

  it('still lists a removed result whose audit entry is missing, at its deleted_at', () => {
    const [result] = pairRemovedResults([row('r1', '2026-11-20T00:00:00Z')], []);
    expect(result).toMatchObject({
      removedAt: new Date('2026-11-20T00:00:00Z'),
      reason: null,
      actorId: null,
    });
  });

  it('keeps the order of the results it is given', () => {
    const results = pairRemovedResults(
      [row('r2', '2026-11-22T00:00:00Z'), row('r1', '2026-11-20T00:00:00Z')],
      []
    );
    expect(results.map((r) => r.id)).toEqual(['r2', 'r1']);
  });
});
