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
import { eq } from 'drizzle-orm';
import 'server-only';

import { positionEditRequestCheckPopulation } from '@/lib/content/check-population';
import {
  type TextCheckQueueReport,
  checkNowReportingFailure,
} from '@/lib/content/text-check-queue';
import { textCheckSweep } from '@/lib/content/text-check-sweep';
import {
  positionEditRequestTextHashSql,
  positionEditRequestTextSql,
  positionEditRequests,
} from '@/lib/db';

export type CheckUncheckedPositionEditRequestTextsReport = TextCheckQueueReport;

const judgeRequests = textCheckSweep({
  table: positionEditRequests,
  population: positionEditRequestCheckPopulation,
  text: positionEditRequestTextSql,
  textHash: positionEditRequestTextHashSql,
  flaggedKind: 'position_edit_request_text_flagged',
  warnings: {
    flagged: 'position-edit-request-text-check-flagged',
    failed: 'position-edit-request-text-check-cron-failed',
  },
});

/**
 * Judges up to `TEXT_CHECK_BATCH_SIZE` unchecked edit requests, oldest
 * first, and records each verdict against the text that was judged. Stops
 * early, without counting a row as failed, when the check is not configured
 * or its daily budget is spent (see `judgeTextQueue`).
 */
export async function checkUncheckedPositionEditRequestTexts(): Promise<CheckUncheckedPositionEditRequestTextsReport> {
  return judgeRequests('[checkUncheckedPositionEditRequestTexts]');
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
  await checkNowReportingFailure('[checkPositionEditRequestTextNow]', (errorLabel) =>
    judgeRequests(errorLabel, eq(positionEditRequests.id, requestId))
  );
}
