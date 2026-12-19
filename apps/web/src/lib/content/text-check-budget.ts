/**
 * Text Check Budget (本文検査の1日の予算) — caps what the post text check
 * can spend on the content check service in one UTC calendar day.
 *
 * @description
 * Before `checkText` sends a text to the service it reserves the text's
 * units here ({@link reserveTextCheckUnits}). The day's limit is
 * {@link TEXT_CHECK_DAILY_BUDGET_UNITS} units, one unit per 1,000 characters
 * of a text rounded up ({@link textUnitsOf}): at
 * {@link TEXT_CHECK_USD_PER_1000_UNITS} per 1,000 units that stays under
 * $1.00 a day. A reservation that would cross the limit is refused, and the
 * caller does not call the service at all.
 *
 * @design "Never start a call that would exceed it", not "stop once exceeded"
 * The reservation is one `UPDATE` that adds the units only while the total
 * stays within the limit (`units + n <= limit` in its `WHERE`); a reservation
 * that would cross it matches no row. The statement is atomic, so two cron
 * runs that overlap cannot together go over the limit. Only the post-text
 * cron calls `checkText` (writing a post does not check its text), so
 * overlapping cron runs are the only concurrent callers. The day's row is
 * created first with `INSERT ... ON CONFLICT (day) DO NOTHING`, so the
 * `UPDATE` always has a row to match, and a new UTC day starts again from
 * zero in a row of its own.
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
import * as Sentry from '@sentry/nextjs';
import { and, eq, isNull, lte, sql } from 'drizzle-orm';
import { Resend } from 'resend';
import 'server-only';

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
 * Guardrails, as charged in 2026-12. Used for the limit above and for the
 * estimate in the notices; when AWS changes the price, revisit all three
 * constants together.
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
 * after a refused one, it sends the day's notice if that notice has not gone
 * out yet ({@link notifyTextCheckBudget}). A notice whose send fails is
 * retried by a later reservation, at most once every
 * {@link TEXT_CHECK_NOTICE_RETRY_INTERVAL_MS} in one process; a notice never
 * makes the reservation itself fail.
 *
 * @param now - The instant whose UTC date is the budget's day.
 */
export async function reserveTextCheckUnits(
  units: number,
  now: Date = new Date()
): Promise<boolean> {
  const day = utcDay(now);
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
 * The least time between two attempts to send the same day's notice of the
 * same kind within one process, after an attempt whose send failed: 10
 * minutes, the interval of the cron that checks post texts.
 */
export const TEXT_CHECK_NOTICE_RETRY_INTERVAL_MS = 10 * 60 * 1000;

/**
 * When this process last tried to send each notice that has not been
 * written as handled yet, keyed `<day>/<kind>`, in epoch milliseconds. See
 * {@link notifyTextCheckBudget} on why the attempts are spaced out.
 */
const lastNoticeAttemptAt = new Map<string, number>();

/** Forgets the attempts {@link notifyTextCheckBudget} spaces out. Tests only. */
export function resetTextCheckBudgetNoticeAttemptsForTests(): void {
  lastNoticeAttemptAt.clear();
}

/**
 * Tells the operator that today's text check has spent half its budget
 * (`half`) or has stopped at the limit (`exhausted`): one email a day for
 * each, and a Sentry warning (`text-check-budget-half` /
 * `text-check-budget-exhausted`, carrying counts only) with each attempt.
 *
 * @design Email as well as Sentry, sent at most once a day
 * Sentry's alert rules (as of 2026-12) notify only for high-priority issues,
 * so a warning-level message is not guaranteed to reach anyone. The email
 * goes where the content-report digest goes, by the same means: to
 * `MODERATION_NOTIFY_EMAIL`, or `CONTACT_TO_EMAIL` when unset, from
 * `CONTACT_FROM_EMAIL` through Resend. Once Resend accepts it, the time is
 * written to the day's `half_notified_at` / `exhausted_notified_at`, which is
 * what keeps it to one a day. The Resend idempotency key
 * `text-check-budget/<day>/<kind>` covers the gap where Resend accepted the
 * email but the column was not written.
 *
 * The email carries the date, counts and a cost estimate only, never a
 * post's text, id or anything about a member. Its content depends only on
 * the day and the kind, not on the units at the moment of sending, so a
 * retry is byte for byte the request the idempotency key was first used for
 * (Resend refuses a reused key with a different payload).
 *
 * @design A failed send is retried, at most every 10 minutes per process
 * Once usage passes half the budget every reservation calls this until the
 * column is written: up to 25 times in one cron run, thousands in a day.
 * A send that fails (taken to be a passing Resend outage) leaves the column
 * null so that a later reservation sends again, but this process remembers
 * when it last tried that day's notice of that kind and does nothing until
 * {@link TEXT_CHECK_NOTICE_RETRY_INTERVAL_MS} has passed. The Sentry warning
 * and the `captureError` report go out only with an attempt, so a failing
 * send costs at most one of each per cron run. On serverless hosting a new
 * instance starts with no memory of earlier attempts, but the cron runs
 * every 10 minutes and one run reserves in one instance, so that still comes
 * to at most one attempt per run.
 *
 * @design Missing mail settings mark the day's notice as handled
 * Without a recipient, sender or API key nothing is sent: the Sentry warnings
 * `text-check-budget-<kind>` and `text-check-budget-notify-unconfigured`
 * (variable names only) are raised, and the time is written to the notice's
 * column all the same, so that day's notice of that kind is not tried
 * again. Missing settings are fixed only by changing the environment and
 * deploying, so trying again on every reservation would only repeat the
 * warnings. The cost: settings added later that day do not bring that day's
 * email; the next day's notices are sent as usual.
 *
 * Nothing here throws: a failure is reported with `captureError`, so a
 * notice can never make a check fail.
 */
export async function notifyTextCheckBudget(
  row: TextCheckUsage,
  kind: TextCheckBudgetNotice,
  now: Date = new Date()
): Promise<void> {
  try {
    const to = process.env.MODERATION_NOTIFY_EMAIL || process.env.CONTACT_TO_EMAIL;
    const from = process.env.CONTACT_FROM_EMAIL;
    const apiKey = process.env.RESEND_API_KEY;
    if (!to || !from || !apiKey) {
      warnBudget(row, kind);
      // Variable names only; the values are addresses and a secret.
      const missing = [
        !to && 'MODERATION_NOTIFY_EMAIL / CONTACT_TO_EMAIL',
        !from && 'CONTACT_FROM_EMAIL',
        !apiKey && 'RESEND_API_KEY',
      ].filter(Boolean);
      console.warn(`[text-check-budget] ${kind} notice not sent; missing ${missing.join(', ')}`);
      Sentry.captureMessage('text-check-budget-notify-unconfigured', {
        level: 'warning',
        extra: { missing },
      });
      await markNoticeHandled(row.day, kind, now);
      return;
    }

    const attemptKey = `${row.day}/${kind}`;
    const lastAttempt = lastNoticeAttemptAt.get(attemptKey);
    if (
      lastAttempt !== undefined &&
      now.getTime() - lastAttempt < TEXT_CHECK_NOTICE_RETRY_INTERVAL_MS
    ) {
      return;
    }
    // Entries of earlier days can no longer be retried; drop them so a
    // long-lived process does not keep them.
    for (const key of lastNoticeAttemptAt.keys()) {
      if (!key.startsWith(`${row.day}/`)) lastNoticeAttemptAt.delete(key);
    }
    lastNoticeAttemptAt.set(attemptKey, now.getTime());

    warnBudget(row, kind);
    const { subject, html } = budgetEmail(row.day, kind);
    const { error } = await new Resend(apiKey).emails.send(
      { from, to, subject, html },
      { idempotencyKey: `text-check-budget/${row.day}/${kind}` }
    );
    if (error) throw new Error(`Text-check budget notice send failed: ${error.message}`);

    await markNoticeHandled(row.day, kind, now);
    lastNoticeAttemptAt.delete(attemptKey);
  } catch (error) {
    captureError(error, '[text-check-budget] notice failed', { extra: { kind, day: row.day } });
  }
}

/** The Sentry warning that the day's budget reached the notice's threshold. */
function warnBudget(row: TextCheckUsage, kind: TextCheckBudgetNotice): void {
  Sentry.captureMessage(`text-check-budget-${kind}`, {
    level: 'warning',
    extra: { day: row.day, units: row.units, budget: TEXT_CHECK_DAILY_BUDGET_UNITS },
  });
}

/**
 * Writes `now` to the day's column for `kind`, unless it already holds a
 * time, which is what stops the notice for the rest of the day.
 */
async function markNoticeHandled(
  day: string,
  kind: TextCheckBudgetNotice,
  now: Date
): Promise<void> {
  const column =
    kind === 'half' ? textCheckUsage.halfNotifiedAt : textCheckUsage.exhaustedNotifiedAt;
  await db
    .update(textCheckUsage)
    .set(kind === 'half' ? { halfNotifiedAt: now } : { exhaustedNotifiedAt: now })
    .where(and(eq(textCheckUsage.day, day), isNull(column)));
}

/** `YYYY-MM-DD` of `now` in UTC, the key of the day's `text_check_usage` row. */
function utcDay(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** An estimate of what `units` cost, as `$0.50`. */
function usd(units: number): string {
  return `$${((units * TEXT_CHECK_USD_PER_1000_UNITS) / 1000).toFixed(2)}`;
}

function count(units: number): string {
  return units.toLocaleString('en-US');
}

/**
 * The notice for `day`. Its text depends on `day` and `kind` alone (see
 * {@link notifyTextCheckBudget} on why), so usage is stated as the threshold
 * that was reached rather than the units at the moment of sending.
 */
function budgetEmail(day: string, kind: TextCheckBudgetNotice): { subject: string; html: string } {
  const limit = `${count(TEXT_CHECK_DAILY_BUDGET_UNITS)} text units (about ${usd(TEXT_CHECK_DAILY_BUDGET_UNITS)})`;
  const lines =
    kind === 'half'
      ? [
          `Date (UTC): ${day}`,
          `The text check has used ${count(TEXT_CHECK_NOTIFY_AT_UNITS)} text units today (about ${usd(TEXT_CHECK_NOTIFY_AT_UNITS)}), half of the daily limit of ${limit}.`,
          'At the limit the check stops for the rest of the day.',
          'Posting works as usual either way; texts left unchecked are checked from the next day (UTC).',
        ]
      : [
          `Date (UTC): ${day}`,
          `The text check has stopped for today: the next text would have taken it past the daily limit of ${limit}.`,
          'Posting works as usual; texts left unchecked are checked from the next day (UTC).',
        ];
  return {
    subject:
      kind === 'half'
        ? `[Blindfold Chess] Text check at ${usd(TEXT_CHECK_NOTIFY_AT_UNITS)} today`
        : '[Blindfold Chess] Text check stopped: daily budget reached',
    html: lines.map((line) => `<p>${line}</p>`).join('\n'),
  };
}
