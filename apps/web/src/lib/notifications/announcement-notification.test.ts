import type { SQL } from 'drizzle-orm';
import { PgDialect } from 'drizzle-orm/pg-core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';
import { captureError } from '@/lib/sentry/capture-error';

const mockExecute = vi.fn();

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: { execute: (...args: unknown[]) => mockExecute(...args) },
}));
vi.mock('@/lib/sentry/capture-error');

const { notifyAllUsersOfAnnouncement } = await import('./announcement-notification');

// Which members get a row, and what is in it, is checked against PostgreSQL in
// announcement-notification.db.test.ts.
describe('notifyAllUsersOfAnnouncement', () => {
  beforeEach(() => {
    mockExecute.mockReset().mockResolvedValue([]);
    vi.mocked(captureError).mockClear();
  });

  it('writes to every member with a single statement', async () => {
    await notifyAllUsersOfAnnouncement('ann-123', 'new-feature', 'New Feature Released');

    expect(mockExecute).toHaveBeenCalledTimes(1);
    const { sql, params } = new PgDialect().sqlToQuery(mockExecute.mock.calls[0][0] as SQL);
    expect(sql).toContain(
      'INSERT INTO "notifications" (user_id, type, target_type, target_id, metadata)'
    );
    expect(sql).toContain('FROM "profiles"');
    expect(params).toEqual([
      'ann-123',
      JSON.stringify({ slug: 'new-feature', title: 'New Feature Released' }),
    ]);
    expect(captureError).not.toHaveBeenCalled();
  });

  it('reports a failed write without throwing, so saving the announcement still succeeds', async () => {
    const failure = new Error('insert failed');
    mockExecute.mockRejectedValue(failure);

    await expect(
      notifyAllUsersOfAnnouncement('ann-123', 'new-feature', 'New Feature Released')
    ).resolves.toBeUndefined();

    expect(captureError).toHaveBeenCalledExactlyOnceWith(failure, expect.any(String), {
      extra: { announcementId: 'ann-123', slug: 'new-feature' },
    });
  });
});
