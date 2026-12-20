'use server';

import {
  countUnreadAdminNotifications,
  markAdminNotificationRead,
  markAllAdminNotificationsRead,
} from '@/lib/admin-notifications/inbox';
import { handleAdminActionError } from '@/lib/server-action-error';
import { isValidUUID } from '@/lib/validations/uuid';

import type { AdminActionResult } from '../../_lib/action-errors';
import { requireAdmin } from '../../_lib/auth';

type MarkReadResult = AdminActionResult<
  'unauthorized' | 'invalidNotification' | 'failedToMarkNotificationRead'
>;

/**
 * Marks one notification read. Read state is shared: once one admin has read
 * a notification it is read for all of them, so nothing here records who.
 */
export async function markNotificationRead(id: string): Promise<MarkReadResult> {
  const auth = await requireAdmin();
  if ('error' in auth) return auth;
  if (typeof id !== 'string' || !isValidUUID(id)) return { error: 'invalidNotification' };
  try {
    await markAdminNotificationRead(id);
    return { success: true };
  } catch (error) {
    return handleAdminActionError(error, '[markNotificationRead]', 'failedToMarkNotificationRead');
  }
}

/**
 * Marks read every notification that existed when the list was rendered.
 * `renderedAt` is that time as the page sent it (ISO 8601): a notification
 * that arrived afterwards was never on the admin's screen and stays unread.
 */
export async function markAllNotificationsRead(renderedAt: string): Promise<MarkReadResult> {
  const auth = await requireAdmin();
  if ('error' in auth) return auth;
  const until = typeof renderedAt === 'string' ? new Date(renderedAt) : new Date(Number.NaN);
  if (Number.isNaN(until.getTime())) return { error: 'invalidNotification' };
  try {
    await markAllAdminNotificationsRead(until);
    return { success: true };
  } catch (error) {
    return handleAdminActionError(
      error,
      '[markAllNotificationsRead]',
      'failedToMarkNotificationRead'
    );
  }
}

/**
 * The number on the bell, for the bell to ask again after a navigation: the
 * admin layout that first supplies it is not rendered again when only the
 * page below it changes. `null` when the caller is not an admin or the count
 * could not be read; the bell then keeps what it shows.
 */
export async function getUnreadNotificationCount(): Promise<number | null> {
  const auth = await requireAdmin();
  if ('error' in auth) return null;
  try {
    return await countUnreadAdminNotifications();
  } catch (error) {
    handleAdminActionError(error, '[getUnreadNotificationCount]', 'failedToMarkNotificationRead');
    return null;
  }
}
