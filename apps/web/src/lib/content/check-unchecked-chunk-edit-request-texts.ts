/**
 * Chunk Edit Request Text Check (チャンク修正提案の定期検査) — judges the
 * proposed title, proposed description and comment of chunk edit requests
 * that have no verdict for their current text, and records each verdict on
 * the `chunk_edit_requests` row: from the cron
 * ({@link checkUncheckedChunkEditRequestTexts}), and for one request right
 * after it is submitted ({@link checkChunkEditRequestTextNow}).
 *
 * @design Why edit requests are checked
 * A request is a member's text shown to other members: every visitor of a
 * draft chunk's page reads the list of submitted suggestions, with each
 * proposed title, proposed description and comment. The app may show such
 * text only when it is filtered, so a request can be shown there only once
 * its text passed this check (`chunkEditRequestTextPassedSql()`). The web
 * shows a request at once, as before.
 *
 * @design The same rules as the chunk check
 * Everything in `check-unchecked-chunk-texts.ts` holds here with "request"
 * for "chunk": submitting never waits for the check, the submit's
 * after-response work judges the one request with the cron behind it,
 * oldest first, a verdict is recorded and never acted on, a failing row is
 * backed off, and only counts reach the inbox and Sentry.
 *
 * @design Which requests are queued
 * `chunkEditRequestCheckPopulation()`: requests whose chunk is live and
 * still a draft, resolved or not but not removed by a moderator, with a
 * proposer account. That is what the chunk page lists; a resolved request stays in
 * that list with its text.
 *
 * @design One text per request, bound to its hash
 * The three fields are judged as one text, `chunkEditRequestTextSql()`, and
 * the verdict is written with the hash Postgres computes over that
 * expression, only while the row still has the text that was judged. A
 * request's text is not editable today, so the guard matters only for
 * whatever edits requests later. Both UPDATEs set `updated_at` to itself:
 * Drizzle refreshes it on every UPDATE it builds unless the column is set
 * explicitly, and a verdict is not a change to the request.
 */
import { type SQL, and, asc, eq, sql } from 'drizzle-orm';
import 'server-only';

import { chunkEditRequestCheckPopulation } from '@/lib/content/check-population';
import {
  TEXT_CHECK_BATCH_SIZE,
  type TextCheckQueueReport,
  type TextCheckQueueRow,
  asTextCheckFailure,
  judgeTextQueue,
  textCheckRetryDueSql,
} from '@/lib/content/text-check-queue';
import { writeCheckVerdict } from '@/lib/content/write-check-verdict';
import {
  chunkEditRequestTextHashSql,
  chunkEditRequestTextSql,
  chunkEditRequests,
  db,
} from '@/lib/db';
import { captureError } from '@/lib/sentry/capture-error';

export type CheckUncheckedChunkEditRequestTextsReport = TextCheckQueueReport;

/**
 * Judges up to `TEXT_CHECK_BATCH_SIZE` unchecked edit requests, oldest
 * first, and records each verdict against the text that was judged. Stops
 * early, without counting a row as failed, when the check is not configured
 * or its daily budget is spent (see `judgeTextQueue`).
 */
export async function checkUncheckedChunkEditRequestTexts(): Promise<CheckUncheckedChunkEditRequestTextsReport> {
  return judgeRequests(await uncheckedRequests(), '[checkUncheckedChunkEditRequestTexts]');
}

/**
 * Judges one edit request's text right after it is submitted. Meant to be
 * called from the submit's after-response work (Next.js `after()`), never
 * before the response.
 *
 * The cron's work for one row: a request the cron's queue would skip is left
 * alone, and a service failure is recorded as the cron records it. Never
 * throws: any other error is reported to Sentry, nothing is written, and the
 * next cron run picks the request up.
 */
export async function checkChunkEditRequestTextNow(requestId: string): Promise<void> {
  try {
    await judgeRequests(
      await uncheckedRequests(eq(chunkEditRequests.id, requestId)),
      '[checkChunkEditRequestTextNow]'
    );
  } catch (error) {
    captureError(asTextCheckFailure(error), '[checkChunkEditRequestTextNow] text check failed');
  }
}

/** The head of the queue, oldest first, narrowed by `only` when given. */
function uncheckedRequests(only?: SQL): Promise<TextCheckQueueRow[]> {
  return db
    .select({ id: chunkEditRequests.id, text: chunkEditRequestTextSql() })
    .from(chunkEditRequests)
    .where(
      and(
        chunkEditRequestCheckPopulation(),
        sql`${chunkEditRequests.contentCheckHash} IS DISTINCT FROM ${chunkEditRequestTextHashSql()}`,
        textCheckRetryDueSql(chunkEditRequests.contentCheckFailedAt),
        only
      )
    )
    .orderBy(asc(chunkEditRequests.createdAt), asc(chunkEditRequests.id))
    .limit(TEXT_CHECK_BATCH_SIZE);
}

/**
 * Judges `rows` and records each verdict, only while the request still has
 * the text that was judged. Besides the check's own columns the UPDATEs set
 * only `updated_at`, to itself.
 */
function judgeRequests(
  rows: readonly TextCheckQueueRow[],
  errorLabel: string
): Promise<CheckUncheckedChunkEditRequestTextsReport> {
  const sameText = (row: TextCheckQueueRow) =>
    and(eq(chunkEditRequests.id, row.id), sql`${chunkEditRequestTextSql()} = ${row.text}`);
  return judgeTextQueue({
    rows,
    errorLabel,
    warnings: {
      flagged: 'chunk-edit-request-text-check-flagged',
      failed: 'chunk-edit-request-text-check-cron-failed',
    },
    writeFailure: async (row) => {
      await db
        .update(chunkEditRequests)
        .set({
          contentCheckFailedAt: sql`now()`,
          updatedAt: sql`${chunkEditRequests.updatedAt}`,
        })
        .where(sameText(row));
    },
    writeVerdict: (row, result) =>
      writeCheckVerdict(result.verdict, 'chunk_edit_request_text_flagged', (tx) =>
        tx
          .update(chunkEditRequests)
          .set({
            contentCheckHash: chunkEditRequestTextHashSql(),
            contentCheckVerdict: result.verdict,
            contentCheckCategories: result.verdict === 'flagged' ? result.categories : null,
            contentCheckFailedAt: null,
            updatedAt: sql`${chunkEditRequests.updatedAt}`,
          })
          .where(sameText(row))
          .returning({ id: chunkEditRequests.id })
      ),
  });
}
