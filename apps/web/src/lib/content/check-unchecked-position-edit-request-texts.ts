/**
 * Problem Edit Request Text Check (問題の編集リクエストの定期検査) — judges
 * the comment of edit requests for puzzles and position-memory problems that
 * have no verdict for their current comment, and records each verdict on the
 * `position_edit_requests` row: from the cron
 * ({@link checkUncheckedPositionEditRequestTexts}), and for one request right
 * after it is submitted ({@link checkPositionEditRequestTextNow}).
 *
 * @design Why edit requests are checked
 * A request's comment is a member's text shown to other members: the
 * problem's suggestions page lists every request with its comment, and the
 * app shows a request to the problem's author. The app may show such text
 * only when it is filtered, so a request with a comment can be shown there
 * only once the comment passed this check
 * (`positionEditRequestTextPassedSql()`). The web shows a request at once,
 * as before.
 *
 * @design Only the comment
 * The rest of a request is ids of tags: a theme is the operator's glossary
 * term, and a chunk's own text has its own check. A request without a
 * comment is never queued (`positionEditRequestCheckPopulation()`), and a
 * check asked for one right after its submit finds nothing to judge.
 *
 * @design The same rules as the chunk edit request check
 * Everything in `check-unchecked-chunk-edit-request-texts.ts` holds here:
 * submitting never waits for the check, the submit's after-response work
 * judges the one request with the cron behind it, oldest first, a verdict is
 * recorded and never acted on, a failing row is backed off, only counts
 * reach the inbox and Sentry, and the verdict is bound to the hash of the
 * comment that was judged.
 */
import { type SQL, and, asc, eq, sql } from 'drizzle-orm';
import 'server-only';

import { positionEditRequestCheckPopulation } from '@/lib/content/check-population';
import {
  TEXT_CHECK_BATCH_SIZE,
  type TextCheckQueueReport,
  type TextCheckQueueRow,
  asTextCheckFailure,
  judgeTextQueue,
  textCheckRetryDueSql,
} from '@/lib/content/text-check-queue';
import { textVerdictColumns, writeCheckVerdict } from '@/lib/content/write-check-verdict';
import {
  db,
  positionEditRequestTextHashSql,
  positionEditRequestTextSql,
  positionEditRequests,
} from '@/lib/db';
import { captureError } from '@/lib/sentry/capture-error';

export type CheckUncheckedPositionEditRequestTextsReport = TextCheckQueueReport;

/**
 * Judges up to `TEXT_CHECK_BATCH_SIZE` unchecked edit requests, oldest
 * first, and records each verdict against the text that was judged. Stops
 * early, without counting a row as failed, when the check is not configured
 * or its daily budget is spent (see `judgeTextQueue`).
 */
export async function checkUncheckedPositionEditRequestTexts(): Promise<CheckUncheckedPositionEditRequestTextsReport> {
  return judgeRequests(await uncheckedRequests(), '[checkUncheckedPositionEditRequestTexts]');
}

/**
 * Judges one edit request's comment right after it is submitted. Meant to be
 * called from the submit's after-response work (Next.js `after()`), never
 * before the response.
 *
 * The cron's work for one row: a request the cron's queue would skip is left
 * alone, and a service failure is recorded as the cron records it. Never
 * throws: any other error is reported to Sentry, nothing is written, and the
 * next cron run picks the request up.
 */
export async function checkPositionEditRequestTextNow(requestId: string): Promise<void> {
  try {
    await judgeRequests(
      await uncheckedRequests(eq(positionEditRequests.id, requestId)),
      '[checkPositionEditRequestTextNow]'
    );
  } catch (error) {
    captureError(asTextCheckFailure(error), '[checkPositionEditRequestTextNow] text check failed');
  }
}

/** The head of the queue, oldest first, narrowed by `only` when given. */
function uncheckedRequests(only?: SQL): Promise<TextCheckQueueRow[]> {
  return db
    .select({ id: positionEditRequests.id, text: positionEditRequestTextSql() })
    .from(positionEditRequests)
    .where(
      and(
        positionEditRequestCheckPopulation(),
        sql`${positionEditRequests.contentCheckHash} IS DISTINCT FROM ${positionEditRequestTextHashSql()}`,
        textCheckRetryDueSql(positionEditRequests.contentCheckFailedAt),
        only
      )
    )
    .orderBy(asc(positionEditRequests.createdAt), asc(positionEditRequests.id))
    .limit(TEXT_CHECK_BATCH_SIZE);
}

/**
 * Judges `rows` and records each verdict, only while the request still has
 * the comment that was judged. Besides the check's own columns the UPDATEs set
 * only `updated_at`, to itself.
 */
function judgeRequests(
  rows: readonly TextCheckQueueRow[],
  errorLabel: string
): Promise<CheckUncheckedPositionEditRequestTextsReport> {
  const sameText = (row: TextCheckQueueRow) =>
    and(eq(positionEditRequests.id, row.id), sql`${positionEditRequestTextSql()} = ${row.text}`);
  return judgeTextQueue({
    rows,
    errorLabel,
    warnings: {
      flagged: 'position-edit-request-text-check-flagged',
      failed: 'position-edit-request-text-check-cron-failed',
    },
    writeFailure: async (row) => {
      await db
        .update(positionEditRequests)
        .set({
          contentCheckFailedAt: sql`now()`,
          updatedAt: sql`${positionEditRequests.updatedAt}`,
        })
        .where(sameText(row));
    },
    writeVerdict: (row, result) =>
      writeCheckVerdict(result.verdict, 'position_edit_request_text_flagged', (tx) =>
        tx
          .update(positionEditRequests)
          .set({
            contentCheckHash: positionEditRequestTextHashSql(),
            ...textVerdictColumns(result),
            updatedAt: sql`${positionEditRequests.updatedAt}`,
          })
          .where(sameText(row))
          .returning({ id: positionEditRequests.id })
      ),
  });
}
