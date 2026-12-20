import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  itRejectsUnauthenticatedCronCalls,
  makeCronRequest,
  restoreCronSecretAfterEach,
} from '../__test-support__/cron-auth';
import { GET } from './route';

vi.mock('@sentry/nextjs');

const mockNotify = vi.fn();
vi.mock('@/lib/moderation/reports/notify', () => ({
  notifyOpenContentReports: () => mockNotify(),
}));

const PATH = '/api/cron/notify-content-reports';

/** Auth gate and both post-auth outcomes of the content-report digest. */
describe('GET /api/cron/notify-content-reports', () => {
  restoreCronSecretAfterEach();

  beforeEach(() => {
    mockNotify.mockReset();
  });

  itRejectsUnauthenticatedCronCalls({ path: PATH, handler: GET, job: mockNotify });

  it('runs the digest and returns its counts when bearer matches CRON_SECRET', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockNotify.mockResolvedValueOnce({
      sent: true,
      newCount: 2,
      staleCount: 1,
      overdueCount: 0,
      newBlockCount: 3,
    });

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      message: 'Content-report notification completed',
      sent: true,
      newCount: 2,
      staleCount: 1,
      overdueCount: 0,
      newBlockCount: 3,
    });
    expect(mockNotify).toHaveBeenCalledTimes(1);
  });

  it('returns 500 when the send fails, leaving the reports for the next run', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockNotify.mockRejectedValueOnce(new Error('Content-report digest send failed: boom'));

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
  });
});
