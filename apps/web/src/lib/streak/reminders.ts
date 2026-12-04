import { getTranslations } from 'next-intl/server';

import { DEFAULT_LOCALE } from '@/config';
import { isSupportedLocale } from '@blindfold-chess/features/locale';
import type { Locale } from '@blindfold-chess/types';
import { inArray, sql } from 'drizzle-orm';
import 'server-only';

import { db, pushTokens } from '@/lib/db';
import { type PushMessage, sendExpoPush } from '@/lib/push/expo';
import { deletePushTokens } from '@/lib/push/tokens';

/**
 * How long after the chosen time a reminder may still go out. Long enough to
 * survive a few missed runs of the 15-minute job, short enough that turning
 * the reminder on in the evening for 07:00 does not send one at once.
 */
const SEND_WINDOW = '59 minutes';

/**
 * Members claimed per run. The rest stay due and are taken by the next runs
 * inside {@link SEND_WINDOW}, so one run never outgrows the function timeout.
 */
const CLAIM_LIMIT = 2_000;

export type ReminderReport = {
  /** Members whose reminder was due and is now marked sent for their day. */
  claimed: number;
  sent: number;
  failed: number;
  removedTokens: number;
};

/**
 * Marks today's reminder as sent for every member it is due for, and returns
 * them. Due means: the reminder is on; in the member's saved time zone it is
 * at or up to {@link SEND_WINDOW} past their chosen time; they have not
 * practised today in that zone; and it has not gone out today. Deleted and
 * banned members are left out (a deleted member's settings are deleted too,
 * but a failed cleanup step must not mean another push), as are members with
 * no device to send to, whose day is left unclaimed for when they add one.
 *
 * @design Claimed before sending, so at most one a day
 *
 * The claim and the check are one `UPDATE ... RETURNING`, and
 * `FOR UPDATE SKIP LOCKED` keeps an overlapping run from taking the same
 * rows. A send that fails after the claim is not retried: a missed reminder
 * costs less than two in one day, and nothing about the streak depends on
 * it.
 */
async function claimDueReminders(): Promise<string[]> {
  const rows = await db.execute<{ user_id: string }>(sql`
    WITH due AS (
      SELECT p.user_id, (now() AT TIME ZONE p.time_zone)::date AS local_today
      FROM user_streak_preferences p
      WHERE p.reminder_enabled
        AND (now() AT TIME ZONE p.time_zone)::time - p.reminder_local_time
          BETWEEN interval '0' AND ${SEND_WINDOW}::interval
        AND p.last_reminded_on IS DISTINCT FROM (now() AT TIME ZONE p.time_zone)::date
        AND NOT EXISTS (
          SELECT 1 FROM user_activity_days d
          WHERE d.user_id = p.user_id
            AND d.local_date = (now() AT TIME ZONE p.time_zone)::date
        )
        AND EXISTS (
          SELECT 1 FROM profiles pr
          WHERE pr.id = p.user_id AND pr.deleted_at IS NULL AND pr.banned_at IS NULL
        )
        AND EXISTS (SELECT 1 FROM push_tokens t WHERE t.user_id = p.user_id)
      LIMIT ${CLAIM_LIMIT}
      FOR UPDATE OF p SKIP LOCKED
    )
    UPDATE user_streak_preferences p
    SET last_reminded_on = due.local_today, updated_at = now()
    FROM due
    WHERE p.user_id = due.user_id
    RETURNING p.user_id
  `);
  return Array.from(rows, (row) => row.user_id);
}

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
