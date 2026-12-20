import { beforeEach, describe, expect, it, vi } from 'vitest';

import {
  getUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from './markNotificationsRead';

const mocks = vi.hoisted(() => ({
  requireAdmin: vi.fn(),
  markOne: vi.fn(),
  markAll: vi.fn(),
  count: vi.fn(),
}));
vi.mock('../../_lib/auth', () => ({ requireAdmin: mocks.requireAdmin }));
vi.mock('@/lib/admin-notifications/inbox', () => ({
  markAdminNotificationRead: mocks.markOne,
  markAllAdminNotificationsRead: mocks.markAll,
  countUnreadAdminNotifications: mocks.count,
}));
vi.mock('@/lib/server-action-error', () => ({
  handleAdminActionError: (_error: unknown, _context: string, error: string) => ({ error }),
}));

const ID = '00000000-0000-4000-8000-000000000001';

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAdmin.mockResolvedValue({ userId: 'admin' });
  mocks.markOne.mockResolvedValue(undefined);
  mocks.markAll.mockResolvedValue(undefined);
  mocks.count.mockResolvedValue(3);
});

describe('admin notification read actions', () => {
  it('do nothing for a caller who is not an admin', async () => {
    mocks.requireAdmin.mockResolvedValue({ error: 'unauthorized' });

    expect(await markNotificationRead(ID)).toEqual({ error: 'unauthorized' });
    expect(await markAllNotificationsRead(new Date().toISOString())).toEqual({
      error: 'unauthorized',
    });
    expect(await getUnreadNotificationCount()).toBeNull();
    expect(mocks.markOne).not.toHaveBeenCalled();
    expect(mocks.markAll).not.toHaveBeenCalled();
    expect(mocks.count).not.toHaveBeenCalled();
  });

  it('marks one notification read by id', async () => {
    expect(await markNotificationRead(ID)).toEqual({ success: true });
    expect(mocks.markOne).toHaveBeenCalledWith(ID);
  });

  it('rejects an id that is not a UUID without touching the inbox', async () => {
    expect(await markNotificationRead('1 OR 1=1')).toEqual({ error: 'invalidNotification' });
    expect(mocks.markOne).not.toHaveBeenCalled();
  });

  it('marks read only up to the time the page was rendered', async () => {
    const renderedAt = '2026-12-20T03:04:05.000Z';

    expect(await markAllNotificationsRead(renderedAt)).toEqual({ success: true });
    expect(mocks.markAll).toHaveBeenCalledWith(new Date(renderedAt));
  });

  it('rejects a render time that is not a date, rather than marking everything read', async () => {
    expect(await markAllNotificationsRead('soon')).toEqual({ error: 'invalidNotification' });
    expect(mocks.markAll).not.toHaveBeenCalled();
  });

  it('reports a failed write as a code the page has a message for', async () => {
    mocks.markOne.mockRejectedValue(new Error('connection lost'));

    expect(await markNotificationRead(ID)).toEqual({ error: 'failedToMarkNotificationRead' });
  });

  it('returns the unread count, or null when it cannot be read', async () => {
    expect(await getUnreadNotificationCount()).toBe(3);

    mocks.count.mockRejectedValue(new Error('connection lost'));
    expect(await getUnreadNotificationCount()).toBeNull();
  });
});
