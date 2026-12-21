import { beforeEach, describe, expect, it, vi } from 'vitest';

import { captureError } from '@/lib/sentry/capture-error';

import {
  itRejectsUnauthenticatedCronCalls,
  makeCronRequest,
  restoreCronSecretAfterEach,
} from '../__test-support__/cron-auth';
import { GET } from './route';

vi.mock('@sentry/nextjs');
vi.mock('@/lib/sentry/capture-error');

const mockDeliver = vi.fn();
const mockWarnOverdue = vi.fn();
const mockPrune = vi.fn();
vi.mock('@/lib/admin-notifications/digest', () => ({
  deliverAdminDigests: () => mockDeliver(),
}));
vi.mock('@/lib/moderation/reports/overdue', () => ({
  warnOverdueContentReports: () => mockWarnOverdue(),
}));
vi.mock('@/lib/admin-notifications/inbox', () => ({
  pruneAdminNotifications: () => mockPrune(),
}));

const PATH = '/api/cron/deliver-admin-notifications';

const DIGESTS = {
  configured: true,
  action: { sent: true, newCount: 2, reminderCount: 1 },
  info: { sent: false, newCount: 0, reminderCount: 0 },
};

/** Auth gate, the order of the three steps, and what a failure of each does. */
describe('GET /api/cron/deliver-admin-notifications', () => {
  restoreCronSecretAfterEach();

  beforeEach(() => {
    mockDeliver.mockReset().mockResolvedValue(DIGESTS);
    mockWarnOverdue.mockReset().mockResolvedValue(0);
    mockPrune.mockReset().mockResolvedValue(undefined);
  });

  itRejectsUnauthenticatedCronCalls({ path: PATH, handler: GET, job: mockDeliver });

  it('warns about overdue reports, sends the digests, prunes, and returns the counts', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockWarnOverdue.mockResolvedValueOnce(3);

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      message: 'Admin notification delivery completed',
      overdueCount: 3,
      ...DIGESTS,
    });
    expect(mockWarnOverdue.mock.invocationCallOrder[0]).toBeLessThan(
      mockDeliver.mock.invocationCallOrder[0]!
    );
    expect(mockDeliver.mock.invocationCallOrder[0]).toBeLessThan(
      mockPrune.mock.invocationCallOrder[0]!
    );
  });

  it('returns 500 when a send fails, after the overdue warning was raised', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockDeliver.mockRejectedValueOnce(new Error('Admin notification action digest send failed'));

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: 'Internal server error' });
    expect(mockWarnOverdue).toHaveBeenCalledTimes(1);
  });

  it('still answers 200 when only the pruning fails, and reports it', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockPrune.mockRejectedValueOnce(new Error('delete failed'));

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));
    expect(res.status).toBe(200);
    expect(captureError).toHaveBeenCalledTimes(1);
  });
});
