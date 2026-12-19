/**
 * Post Text Check (投稿文の定期検査) — judges the text of posts that have no
 * verdict for their current content and records each verdict on the row.
 * Run every ten minutes by `/api/cron/check-post-texts`.
 *
 * @design Only this job checks, never the write paths
 * Creating, replying to and editing a post do not call the check: writing
 * stays as fast as it was, gains no new way to fail, and a post is accepted
 * whatever the check's state or budget. This job is the one path that judges
 * texts, every ten minutes, oldest post first, for every live post whatever
 * its `topic_type`. The price is that a new or edited post reaches the app
 * (which shows only posts whose current text `passed`) up to ten minutes
 * later; the web shows it at once, as before. Checking right after each write
 * was not done: it would touch all three write paths and give each of them
 * its own handling of a service outage.
 *
 * @design Record a verdict, never delete
 * A `flagged` post is recorded as such and stays where it is: the web shows
 * it as before and the app's API leaves it out. Removing content that has
 * already been public is a decision a person makes from the moderation
 * runbook, not something a classifier does on its own, and a false positive
 * would otherwise make a member's post silently disappear. Putting flagged
 * posts in the report queue automatically was not done either: a
 * classifier's false positives would use up the time the site promises for
 * handling member reports. What the run found reaches a person as the Sentry
 * warning `text-check-flagged`, carrying counts only — never a post id, user
 * id or text, which would put member data in Sentry.
 *
 * @design Verdicts are bound to the content they judged
 * "Unchecked" is `content_check_hash IS DISTINCT FROM` the SHA-256 of the
 * current content, computed by Postgres both when the verdict is written and
 * when it is compared. A row leaves the queue exactly when a verdict is
 * written for its current text, and an edited post re-enters it on its own,
 * without the edit path having to reset anything. With nothing unchecked the
 * run is one query.
 *
 * @design The daily budget, not this job, caps the cost
 * {@link checkText} reserves each text's units from a site-wide daily budget
 * and refuses once it is spent; this job sets no count limit of its own.
 * {@link UNCHECKED_POST_TEXT_BATCH_SIZE} only keeps one run short. On a day
 * the budget runs out, the remaining posts stay unchecked until the budget
 * resets (the next UTC day): posting, editing and the web are unaffected, and
 * the posts only reach the app later.
 *
 * @design Failures back off, and a run of them stops the run
 * A row that could not be judged (the service throwing or timing out) is
 * counted in `failed` and left unchecked, and the run moves on to the next
 * row. Every attempt has already reserved its units, and a reservation is
 * never given back, so failures spend the budget as verdicts do. Two cases
 * would let them spend it all: a text the service rejects on every attempt
 * would stay at the head of the oldest-first queue and be retried every ten
 * minutes, and an outage would fail all 25 rows of every run. So a failed
 * row gets `content_check_failed_at` and stays out of the queue for
 * {@link UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS} hours, which also lets the
 * posts behind it be judged; and
 * {@link UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES} failures in a row
 * end the run, taken as the service being down, so an outage spends at most
 * that many reservations a run. A verdict resets the count and clears the
 * row's `content_check_failed_at`. A run with failures is reported as the
 * Sentry warning `text-check-cron-failed` (counts only), so a queue that has
 * stopped draining is noticed.
 */
import * as Sentry from '@sentry/nextjs';
import { and, asc, eq, isNull, sql } from 'drizzle-orm';
import 'server-only';

import {
  TextCheckBudgetExhaustedError,
  type TextCheckResult,
  checkText,
} from '@/lib/content/text-check';
import { db, topicPostContentHashSql, topicPosts } from '@/lib/db';
import { captureError } from '@/lib/sentry/capture-error';

/**
 * Rows judged per run. Not a cost limit (the check's daily budget is): it
 * keeps a run short even when every call waits for the service's timeout.
 * At one run every ten minutes this still clears 3,600 posts a day.
 */
export const UNCHECKED_POST_TEXT_BATCH_SIZE = 25;

/**
 * Hours a row stays out of the queue after the check failed on it. Six
 * gives a text the service keeps rejecting four attempts a day instead of
 * 144, while a row that failed during a passing outage is judged the same
 * day.
 */
export const UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS = 6;

/**
 * Failures in a row that end a run. A row that fails on its own is followed
 * by rows that pass; several in a row point to the service being down, and
 * every further attempt would only spend reserved units on another failure.
 */
export const UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES = 3;

export type CheckUncheckedPostTextsReport = {
  /** Rows taken from the queue and attempted this run. */
  checked: number;
  /** `passed` verdicts written. */
  passed: number;
  /** `flagged` verdicts written. */
  flagged: number;
  /**
   * Rows that could not be judged: they stay unchecked and out of the queue
   * for {@link UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS} hours.
   */
  failed: number;
};

/**
 * Judges up to {@link UNCHECKED_POST_TEXT_BATCH_SIZE} unchecked live posts,
 * oldest first, and records each verdict against the text that was judged.
 *
 * A row that fails gets `content_check_failed_at = now()` (when its text is
 * still the one that was read), and
 * {@link UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES} failures in a row end
 * the run (see the module's TSDoc on why).
 *
 * Stops early, without counting the row as failed, when the check is not
 * configured (a production deployment missing its AWS configuration) or its
 * daily budget is spent: neither is a fault of the row, and a later run picks
 * it up again. The spent budget is not reported here — the budget raises its
 * own warning once a day. Local development and Preview judge against the
 * check's stub, so a run there writes the stub's verdicts.
 *
 * A verdict whose post was edited while it was being judged is not written
 * (it is counted in `checked` only): the UPDATE matches the text that was
 * read, so it can never attach this text's verdict to the text that replaced
 * it. Neither UPDATE (verdict or failure) moves `updated_at` — the web and
 * the app show a post whose `updated_at` moved as edited, and recording a
 * check is not an edit.
 */
export async function checkUncheckedPostTexts(): Promise<CheckUncheckedPostTextsReport> {
  const report: CheckUncheckedPostTextsReport = { checked: 0, passed: 0, flagged: 0, failed: 0 };

  const rows = await db
    .select({ id: topicPosts.id, content: topicPosts.content })
    .from(topicPosts)
    .where(
      and(
        isNull(topicPosts.deletedAt),
        sql`${topicPosts.contentCheckHash} IS DISTINCT FROM ${topicPostContentHashSql()}`,
        sql`(${topicPosts.contentCheckFailedAt} IS NULL OR ${topicPosts.contentCheckFailedAt} < now() - make_interval(hours => ${UNCHECKED_POST_TEXT_RETRY_AFTER_HOURS}))`
      )
    )
    .orderBy(asc(topicPosts.createdAt), asc(topicPosts.id))
    .limit(UNCHECKED_POST_TEXT_BATCH_SIZE);
  if (rows.length === 0) return report;

  let serviceErrorReported = false;
  let consecutiveFailures = 0;

  for (const row of rows) {
    let result: TextCheckResult;
    try {
      result = await checkText(row.content);
    } catch (error) {
      // The spent budget was already raised as a Sentry warning by the
      // budget; every later row would be refused the same way until the
      // next UTC day.
      if (error instanceof TextCheckBudgetExhaustedError) break;
      // One report per run: an outage fails every row the same way. The
      // error is the service's and carries neither the text nor the member.
      if (!serviceErrorReported) {
        captureError(error, '[checkUncheckedPostTexts] text check failed');
        serviceErrorReported = true;
      }
      report.checked++;
      report.failed++;
      await db
        .update(topicPosts)
        .set({
          contentCheckFailedAt: sql`now()`,
          // As for the verdict below: keep the post from turning "edited".
          updatedAt: sql`${topicPosts.updatedAt}`,
        })
        .where(and(eq(topicPosts.id, row.id), eq(topicPosts.content, row.content)));
      consecutiveFailures++;
      if (consecutiveFailures >= UNCHECKED_POST_TEXT_MAX_CONSECUTIVE_FAILURES) break;
      continue;
    }

    // Not configured: nothing can be judged this run, and no row is at fault.
    if (result.verdict === 'unconfigured') break;
    report.checked++;
    consecutiveFailures = 0;

    const written = await db
      .update(topicPosts)
      .set({
        contentCheckHash: topicPostContentHashSql(),
        contentCheckVerdict: result.verdict,
        contentCheckFailedAt: null,
        // Drizzle refreshes `updated_at` on every UPDATE it builds unless the
        // column is set explicitly; set it to itself so the post does not
        // turn "edited".
        updatedAt: sql`${topicPosts.updatedAt}`,
      })
      .where(and(eq(topicPosts.id, row.id), eq(topicPosts.content, row.content)))
      .returning({ id: topicPosts.id });
    if (written.length === 0) continue;

    if (result.verdict === 'passed') report.passed++;
    else report.flagged++;
  }

  if (report.flagged > 0) {
    Sentry.captureMessage('text-check-flagged', {
      level: 'warning',
      extra: { flagged: report.flagged, checked: report.checked },
    });
  }
  if (report.failed > 0) {
    Sentry.captureMessage('text-check-cron-failed', {
      level: 'warning',
      extra: { failed: report.failed, checked: report.checked },
    });
  }

  return report;
}
