/**
 * Text Check Budget (本文検査の1日の予算) — caps what the text check can
 * spend on the content check service in one UTC calendar day, across every
 * kind of text it judges: posts, published games and their comments, chunks,
 * chunk edit requests, member articles and profile bios.
 *
 * @description
 * Before `checkText` (or `checkLongText`, for a text judged in pieces) sends
 * a text to the service it reserves the text's units here
 * ({@link reserveTextCheckUnits}). The day's limit is
 * {@link TEXT_CHECK_DAILY_BUDGET_UNITS} units, one unit per 1,000 characters
 * of a text rounded up ({@link textUnitsOf}): at
 * {@link TEXT_CHECK_USD_PER_1000_UNITS} per 1,000 units that stays under
 * $1.00 a day. A reservation that would cross the limit is refused, and the
 * caller does not call the service at all.
 *
 * @design "Never start a call that would exceed it", not "stop once exceeded"
 * The reservation is one `UPDATE` that adds the units only while the total
 * stays within the limit (`units + n <= limit` in its `WHERE`); a reservation
 * that would cross it matches no row. The statement is atomic, so callers
 * that overlap cannot together go over the limit. There are many at once:
 * the cron (`/api/cron/check-post-texts`, whose runs can overlap) and the
 * check each write path starts for its own row right after responding
 * (`check…TextNow` from Next.js `after()`: a game, a game comment, a chunk,
 * an edit request, a member article). The day's row is created first with
 * `INSERT ... ON CONFLICT (day) DO NOTHING`, so the `UPDATE` always has a row
 * to match, and a new UTC day starts again from zero in a row of its own.
 *
 * A text judged in pieces reserves the units of all its pieces in one
 * reservation, so it is refused whole when the day cannot cover it (see
 * `checkLongText`).
 *
 * @design What a member article costs
 * A post, a comment, a game's or chunk's text and a bio are one to five
 * units each. A member article is up to 50,000 characters of body plus its
 * title and excerpt: about 51 units, 0.8% of the day's 6,666
 * ({@link TEXT_CHECK_DAILY_BUDGET_UNITS}), spent when it is published and
 * again on every save of a published article, because a save changes the
 * text the verdict is bound to. (Up to 55: each piece of a split body is
 * rounded up to a whole unit.) So 130 checks of maximum-length articles
 * would spend a whole day's budget, and every other text would then wait for
 * the next UTC day.
 * That is accepted while few members can write articles
 * (`MEMBER_ARTICLES_ALLOWED_USER_IDS`), and the save itself is rate-limited
 * per member (`RATE_LIMITS.updateMemberArticle`). The half-budget notice
 * below is what would show it happening. The budget is not raised for
 * articles: the limit is what keeps the day under $1.00.
 *
 * A reservation is never given back, not even when the service call then
 * fails or times out: AWS may have billed a call whose answer never arrived,
 * so the count errs on the side of counting too much.
 *
 * @design Its own table, not `rate_limit_events`
 * Usage lives in `text_check_usage`, one row per day. Counting
 * `rate_limit_events` (as the avatar check's budget does) was rejected:
 * its `user_id` is required and the cron that checks posts acts for no
 * member, and it counts one row per event while one check costs a variable
 * number of units. Capping only the number of texts per run was rejected
 * too: at its worst it comes to about $1.08 a day, over the $1.00 the limit
 * is meant to hold. That is also why `@/lib/security/rate-limit` is not used
 * here.
 */
import { utcDateKey } from '@blindfold-chess/features/exp';
import * as Sentry from '@sentry/nextjs';
import { and, eq, isNull, lte, sql } from 'drizzle-orm';
import 'server-only';

import { notifyAdmins } from '@/lib/admin-notifications/notify';
import { type TextCheckUsage, db, textCheckUsage } from '@/lib/db';
import { captureError } from '@/lib/sentry/capture-error';

/**
 * The most units the text check may reserve in one UTC calendar day: 6,666
 * units at {@link TEXT_CHECK_USD_PER_1000_UNITS} is $0.9999, under $1.00.
 *
 * This, {@link TEXT_CHECK_NOTIFY_AT_UNITS} and
 * {@link TEXT_CHECK_USD_PER_1000_UNITS} are derived from the price AWS
 * charged in 2026-12; when AWS changes it, revisit all three together.
 */
export const TEXT_CHECK_DAILY_BUDGET_UNITS = 6666;

/**
 * Usage at which the "half the budget is spent" notice goes out: 3,333
 * units, about $0.50. Revisit with {@link TEXT_CHECK_DAILY_BUDGET_UNITS}
 * when the price changes.
 */
export const TEXT_CHECK_NOTIFY_AT_UNITS = 3333;

/**
 * US dollars per 1,000 text units for the content filters of Amazon Bedrock
 * Guardrails, as charged in 2026-12. Used for the limit above; when AWS
 * changes the price, revisit all three constants together.
 */
export const TEXT_CHECK_USD_PER_1000_UNITS = 0.15;

/** Which of the day's two notices {@link notifyTextCheckBudget} sends. */
export type TextCheckBudgetNotice = 'half' | 'exhausted';

/**
 * The units the service bills for `text`: one per 1,000 characters, rounded
 * up, and at least one. `length` counts UTF-16 code units, which is never
 * fewer than the characters, so the count can be too high but never too low.
 */
export function textUnitsOf(text: string): number {
  return Math.max(1, Math.ceil(text.length / 1000));
}

/**
 * Reserves `units` from today's (UTC) budget. Returns `true` when they were
 * reserved and the service may be called, `false` when the reservation would
 * have crossed {@link TEXT_CHECK_DAILY_BUDGET_UNITS} (nothing is reserved
 * then, and the service must not be called).
 *
 * After a reservation that reaches {@link TEXT_CHECK_NOTIFY_AT_UNITS}, and
 * after a refused one, it records the day's notice if that notice has not
 * been recorded yet ({@link notifyTextCheckBudget}). A notice never makes
 * the reservation itself fail.
 *
 * @param now - The instant whose UTC date is the budget's day.
 */
export async function reserveTextCheckUnits(
  units: number,
  now: Date = new Date()
): Promise<boolean> {
  const day = utcDateKey(now);
  await db
    .insert(textCheckUsage)
    .values({ day })
    .onConflictDoNothing({ target: textCheckUsage.day });
  const [reserved] = await db
    .update(textCheckUsage)
    .set({ units: sql`${textCheckUsage.units} + ${units}` })
    .where(
      and(
        eq(textCheckUsage.day, day),
        lte(sql`${textCheckUsage.units} + ${units}`, TEXT_CHECK_DAILY_BUDGET_UNITS)
      )
    )
    .returning();

  if (reserved) {
    if (reserved.units >= TEXT_CHECK_NOTIFY_AT_UNITS && reserved.halfNotifiedAt === null) {
      await notifyTextCheckBudget(reserved, 'half', now);
    }
    return true;
  }

  const [current] = await db.select().from(textCheckUsage).where(eq(textCheckUsage.day, day));
  if (current && current.exhaustedNotifiedAt === null) {
    await notifyTextCheckBudget(current, 'exhausted', now);
  }
  return false;
}

/**
 * Tells the operator that today's text check has spent half its budget
 * (`half`) or has stopped at the limit (`exhausted`): once a day for each, a
 * notification in the admin inbox (`text_check_budget_half` /
 * `text_check_budget_exhausted`) and a Sentry warning
 * (`text-check-budget-half` / `text-check-budget-exhausted`, carrying counts
 * only).
 *
 * @design The inbox, and through it the admin emails, as well as Sentry
 * Sentry's alert rules (as of 2026-12) notify only for high-priority issues,
 * so a warning-level message is not guaranteed to reach anyone. The
 * notification is what does: the inbox's emails (`deliverAdminDigests`)
 * carry it to the moderators' address, the stop within the hour and the
 * half-way mark in the daily summary. This module sends nothing itself; it
 * used to send an email of its own, with its own retry and its own handling
 * of missing mail settings, all of which the inbox's delivery now does for
 * every kind of notice.
 *
 * @design Once a day, decided by the day's row
 * The notice is claimed by writing the time to the day's `half_notified_at`
 * / `exhausted_notified_at` with an UPDATE that matches only while the
 * column is null. The notification is inserted in the same transaction, only
 * when that UPDATE changed the row. Once usage passes half the budget every
 * reservation calls this (up to 25 times in one cron run, and overlapping
 * runs at once), and exactly one of those calls finds the column null.
 *
 * Nothing here throws: a failure is reported with `captureError`, so a
 * notice can never make a check fail. The column is then still null, and the
 * next reservation records the notice.
 */
export async function notifyTextCheckBudget(
  row: TextCheckUsage,
  kind: TextCheckBudgetNotice,
  now: Date = new Date()
): Promise<void> {
  try {
    const column =
      kind === 'half' ? textCheckUsage.halfNotifiedAt : textCheckUsage.exhaustedNotifiedAt;
    const claimed = await db.transaction(async (tx) => {
      const updated = await tx
        .update(textCheckUsage)
        .set(kind === 'half' ? { halfNotifiedAt: now } : { exhaustedNotifiedAt: now })
        .where(and(eq(textCheckUsage.day, row.day), isNull(column)))
        .returning({ day: textCheckUsage.day });
      if (updated.length === 0) return false;
      await notifyAdmins(tx, {
        kind: kind === 'half' ? 'text_check_budget_half' : 'text_check_budget_exhausted',
      });
      return true;
    });
    if (!claimed) return;

    Sentry.captureMessage(`text-check-budget-${kind}`, {
      level: 'warning',
      extra: { day: row.day, units: row.units, budget: TEXT_CHECK_DAILY_BUDGET_UNITS },
    });
  } catch (error) {
    captureError(error, '[text-check-budget] notice failed', { extra: { kind, day: row.day } });
  }
}
