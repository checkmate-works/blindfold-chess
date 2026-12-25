'use server';

import { and, eq } from 'drizzle-orm';

import { getAuthenticatedUser, getOptionalUser } from '@/lib/auth';
import { db, notifications } from '@/lib/db';
import { isMutableNotificationType } from '@/lib/notifications/mutable-types';
import { setNotificationTypeMuted } from '@/lib/notifications/mutes';

import { getUnreadCount as getUnreadCountQuery, inNotificationTab } from '../_lib/queries';
import type { NotificationTab } from '../_lib/tabs';
import { isNotificationTab } from '../_lib/tabs';

export async function getUnreadCount(): Promise<number> {
  const user = await getOptionalUser();
  if (!user) return 0;
  return getUnreadCountQuery(user.id);
}

export async function markAsRead(notificationId: string): Promise<void> {
  const user = await getAuthenticatedUser();

  await db
    .update(notifications)
    .set({ isRead: true })
    .where(and(eq(notifications.id, notificationId), eq(notifications.userId, user.id)));
}

/**
 * Mark every unread notification of one tab read. The button sits on a tab and
 * acts on that tab alone, so that it never clears unread items the member has
 * not been shown.
 */
export async function markAllAsRead(tab: NotificationTab): Promise<void> {
  const user = await getAuthenticatedUser();
  // This action is callable directly over the network, so `tab` can be
  // anything despite its type.
  if (!isNotificationTab(tab)) return;

  await db
    .update(notifications)
    .set({ isRead: true })
    .where(
      and(
        eq(notifications.userId, user.id),
        eq(notifications.isRead, false),
        inNotificationTab(tab)
      )
    );
}

export async function setNotificationMute(type: string, muted: boolean): Promise<void> {
  const user = await getAuthenticatedUser();
  // Defensive runtime check: this action is callable directly over the
  // network, so a caller could send a `type` outside the union despite the
  // client only ever offering MUTABLE_NOTIFICATION_TYPES as toggles.
  if (!isMutableNotificationType(type)) return;

  await setNotificationTypeMuted(user.id, type, muted);
}
