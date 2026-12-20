import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  itRejectsUnauthenticatedCronCalls,
  makeCronRequest,
  restoreCronSecretAfterEach,
} from '../__test-support__/cron-auth';
import { GET } from './route';

vi.mock('@sentry/nextjs');

const mockCheck = vi.fn();
vi.mock('@/lib/content/check-unchecked-post-texts', () => ({
  checkUncheckedPostTexts: () => mockCheck(),
}));

const mockCheckGames = vi.fn();
vi.mock('@/lib/content/check-unchecked-game-texts', () => ({
  checkUncheckedGameTexts: () => mockCheckGames(),
}));

const mockCheckGameComments = vi.fn();
vi.mock('@/lib/content/check-unchecked-game-comment-texts', () => ({
  checkUncheckedGameCommentTexts: () => mockCheckGameComments(),
}));

const mockCheckBios = vi.fn();
vi.mock('@/lib/users/check-unchecked-bios', () => ({
  checkUncheckedBios: () => mockCheckBios(),
}));

const PATH = '/api/cron/check-post-texts';

/** Auth gate and both post-auth outcomes of the post text check cron. */
describe('GET /api/cron/check-post-texts — auth', () => {
  restoreCronSecretAfterEach();

  beforeEach(() => {
    mockCheck.mockReset();
    mockCheckGames.mockReset();
    mockCheckGameComments.mockReset();
    mockCheckBios.mockReset();
  });

  itRejectsUnauthenticatedCronCalls({ path: PATH, handler: GET, job: mockCheck });

  it('runs the post check, then the published game check, then the game comment check, then the bio check, and returns all four counts when bearer matches CRON_SECRET exactly', async () => {
    process.env.CRON_SECRET = 'super-secret';
    const order: string[] = [];
    mockCheck.mockImplementationOnce(async () => {
      order.push('posts');
      return { checked: 3, passed: 2, flagged: 1, failed: 0 };
    });
    mockCheckGames.mockImplementationOnce(async () => {
      order.push('games');
      return { checked: 2, passed: 1, flagged: 0, failed: 1 };
    });
    mockCheckGameComments.mockImplementationOnce(async () => {
      order.push('gameComments');
      return { checked: 4, passed: 3, flagged: 1, failed: 0 };
    });
    mockCheckBios.mockImplementationOnce(async () => {
      order.push('bios');
      return { checked: 1, passed: 1, flagged: 0, failed: 0 };
    });

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      message: 'Post text check completed',
      checked: 3,
      passed: 2,
      flagged: 1,
      failed: 0,
      games: { checked: 2, passed: 1, flagged: 0, failed: 1 },
      gameComments: { checked: 4, passed: 3, flagged: 1, failed: 0 },
      bios: { checked: 1, passed: 1, flagged: 0, failed: 0 },
    });
    expect(order).toEqual(['posts', 'games', 'gameComments', 'bios']);
  });

  it('returns 500 when the check throws (post-auth error path)', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockCheck.mockRejectedValueOnce(new Error('boom'));

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});
