import { getTranslations } from 'next-intl/server';

import { DEFAULT_LOCALE } from '@/config';
import { isSupportedLocale } from '@blindfold-chess/features/locale';
import type { Locale } from '@blindfold-chess/types';
import { inArray } from 'drizzle-orm';
import 'server-only';

import { db, pushTokens } from '@/lib/db';
import { type PushMessage, sendExpoPush } from '@/lib/push/expo';
import { deletePushTokens } from '@/lib/push/tokens';

import { claimDueReminders } from './claim-due-reminders';

export type ReminderReport = {
  /** Members whose reminder was due and is now marked sent for their day. */
  claimed: number;
  sent: number;
  failed: number;
  removedTokens: number;
};

/** The reminder in each language, read once per run. */
async function reminderCopy(locales: ReadonlySet<Locale>) {
  const copy = new Map<Locale, { title: string; body: string }>();
  for (const locale of locales) {
    const t = await getTranslations({ locale, namespace: 'StreakReminder' });
    copy.set(locale, { title: t('title'), body: t('body') });
  }
  return copy;
}

/**
 * Sends the day's practice reminder (練習のリマインダー) to every member it
 * is due for, on every device they registered, each in that device's
 * language.
 *
 * The copy invites practice and says nothing about the streak: no count, and
 * nothing about losing one. A reminder that warns of a loss turns a rest day
 * into a failure, which is the opposite of what the streak is for.
 */
export async function sendStreakReminders(): Promise<ReminderReport> {
  const userIds = await claimDueReminders();
  if (userIds.length === 0) return { claimed: 0, sent: 0, failed: 0, removedTokens: 0 };

  const rows = await db
    .select({ token: pushTokens.expoPushToken, locale: pushTokens.locale })
    .from(pushTokens)
    .where(inArray(pushTokens.userId, userIds));
  // The route checks the locale on the way in; this only keeps a row written
  // some other way from failing the whole run.
  const devices = rows.map((row) => ({
    token: row.token,
    locale: isSupportedLocale(row.locale) ? row.locale : DEFAULT_LOCALE,
  }));

  const copy = await reminderCopy(new Set(devices.map((device) => device.locale)));
  const messages: PushMessage[] = devices.map((device) => ({
    to: device.token,
    ...copy.get(device.locale)!,
    data: { kind: 'streak_reminder' },
  }));

  const report = await sendExpoPush(messages);
  await deletePushTokens(report.unregisteredTokens);

  return {
    claimed: userIds.length,
    sent: report.sent,
    failed: report.failed,
    removedTokens: report.unregisteredTokens.length,
  };
}
