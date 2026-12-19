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

const PATH = '/api/cron/check-post-texts';

/** Auth gate and both post-auth outcomes of the post text check cron. */
describe('GET /api/cron/check-post-texts — auth', () => {
  restoreCronSecretAfterEach();

  beforeEach(() => {
    mockCheck.mockReset();
  });

  itRejectsUnauthenticatedCronCalls({ path: PATH, handler: GET, job: mockCheck });

  it('runs the check and returns its counts when bearer matches CRON_SECRET exactly', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockCheck.mockResolvedValueOnce({ checked: 3, passed: 2, flagged: 1, failed: 0 });

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      message: 'Post text check completed',
      checked: 3,
      passed: 2,
      flagged: 1,
      failed: 0,
    });
    expect(mockCheck).toHaveBeenCalledTimes(1);
  });

  it('returns 500 when the check throws (post-auth error path)', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockCheck.mockRejectedValueOnce(new Error('boom'));

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});
