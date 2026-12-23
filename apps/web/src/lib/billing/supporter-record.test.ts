import { beforeEach, describe, expect, it, vi } from 'vitest';

import { actualDbSchema } from '@/lib/db/__test-support__/schema-actual';

const { mockReturning, mockNotifyAdmins, tx } = vi.hoisted(() => {
  const mockReturning = vi.fn();
  return {
    mockReturning,
    mockNotifyAdmins: vi.fn(),
    tx: { update: () => ({ set: () => ({ where: () => ({ returning: mockReturning }) }) }) },
  };
});

vi.mock('@/lib/db', async () => ({
  ...(await actualDbSchema()),
  db: { transaction: (run: (executor: typeof tx) => Promise<unknown>) => run(tx) },
}));
vi.mock('@/lib/admin-notifications/notify', () => ({ notifyAdmins: mockNotifyAdmins }));

const { recordSupporter } = await import('./supporter-record');

const USER_ID = '00000000-0000-4000-8000-000000000001';

beforeEach(() => {
  mockReturning.mockReset();
  mockNotifyAdmins.mockReset().mockResolvedValue(true);
});

describe('recordSupporter', () => {
  it('notifies the admins of a first support, in the transaction that records it', async () => {
    mockReturning.mockResolvedValue([{ id: USER_ID }]);

    await recordSupporter(USER_ID);

    expect(mockNotifyAdmins).toHaveBeenCalledExactlyOnceWith(tx, {
      kind: 'new_supporter',
      target: { type: 'user', id: USER_ID },
    });
  });

  it('notifies nobody when the member had already supported, or has no profile', async () => {
    mockReturning.mockResolvedValue([]);

    await recordSupporter(USER_ID);

    expect(mockNotifyAdmins).not.toHaveBeenCalled();
  });

  it('fails when the notification cannot be written, so that Stripe retries the event', async () => {
    mockReturning.mockResolvedValue([{ id: USER_ID }]);
    mockNotifyAdmins.mockRejectedValue(new Error('insert failed'));

    await expect(recordSupporter(USER_ID)).rejects.toThrow('insert failed');
  });
});
