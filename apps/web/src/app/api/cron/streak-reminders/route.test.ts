import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  itRejectsUnauthenticatedCronCalls,
  makeCronRequest,
  restoreCronSecretAfterEach,
} from '../__test-support__/cron-auth';
import { GET } from './route';

vi.mock('@sentry/nextjs');

const mockSend = vi.fn();
vi.mock('@/lib/streak/reminders', () => ({
  sendStreakReminders: (...args: unknown[]) => mockSend(...args),
}));

const PATH = '/api/cron/streak-reminders';

describe('GET /api/cron/streak-reminders', () => {
  restoreCronSecretAfterEach();

  beforeEach(() => {
    mockSend.mockReset();
  });

  itRejectsUnauthenticatedCronCalls({ path: PATH, handler: GET, job: mockSend });

  it('sends the due reminders and reports the counts', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockSend.mockResolvedValueOnce({ claimed: 3, sent: 4, failed: 1, removedTokens: 1 });

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      message: 'Streak reminders sent',
      claimed: 3,
      sent: 4,
      failed: 1,
      removedTokens: 1,
    });
  });

  it('answers 500 when the job throws', async () => {
    process.env.CRON_SECRET = 'super-secret';
    mockSend.mockRejectedValueOnce(new Error('connection reset'));
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    const res = await GET(makeCronRequest(PATH, 'Bearer super-secret'));

    expect(res.status).toBe(500);
    errorSpy.mockRestore();
  });
});
