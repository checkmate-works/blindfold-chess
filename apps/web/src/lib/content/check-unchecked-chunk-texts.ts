/**
 * Chunk Text Check (チャンクの題名・説明の定期検査) — judges the title and
 * description of chunks that have no verdict for their current text, and
 * records each verdict on the `chunks` row: from the cron
 * ({@link checkUncheckedChunkTexts}), and for one chunk right after it is
 * written ({@link checkChunkTextNow},
 * {@link checkChunkTextOfEditRequestNow}).
 *
 * @design Why chunks are checked
 * A chunk's title and description are written by a member and read by
 * everyone. The app may show other members' text only when it is filtered,
 * which is what the app stores accept for content written by other users, so
 * a chunk can be shown there only once its current text passed this check
 * (`chunkTextPassedSql()`). The web shows a chunk at once, as before.
 *
 * @design The same rules as the game check, not a second design
 * The rules are those of `check-unchecked-post-texts.ts`, whose module TSDoc
 * has the reasoning, applied as `check-unchecked-game-texts.ts` applies them,
 * and the loop is the shared `judgeTextQueue`:
 * - Creating and editing never wait for the check and never fail with it.
 *   The Server Actions answer first and then judge that one chunk in the
 *   request's after-response work (Next.js `after()`): the same query and
 *   the same verdict write as the cron, for one row. When that work fails,
 *   times out or finds the budget spent, nothing is written and the cron
 *   judges the chunk.
 * - Oldest first, `TEXT_CHECK_BATCH_SIZE` rows a run; the check's daily
 *   budget, shared with the other text checks, is what caps the cost.
 * - A verdict is recorded, never acted on: a `flagged` chunk stays on the
 *   web. Removing it is a moderator's decision (Remove in the review queue,
 *   or a `chunk` report's "Remove content").
 * - A row the service fails on is backed off for
 *   `TEXT_CHECK_RETRY_AFTER_HOURS` hours, and a run of failures ends the run.
 * - What reaches a person carries counts only, never a chunk id, author or
 *   text: the admin inbox notification written with each `flagged` verdict,
 *   and the Sentry warnings.
 *
 * @design Which chunks are queued
 * `chunkCheckPopulation()`: chunks that are not deleted and have an author
 * account, drafts included, because a draft is listed publicly too.
 *
 * @design One text per chunk, bound to its hash
 * The title and description are judged as one text, `chunkTextSql()`. The
 * verdict is written with the hash Postgres computes over that same
 * expression (`chunkTextHashSql()`), and only while the row still has the
 * text that was judged, so an edit by the owner or an accepted edit request
 * puts the chunk back in the queue without either write path resetting
 * anything. Both UPDATEs set `updated_at` to itself: Drizzle refreshes it on
 * every UPDATE it builds unless the column is set explicitly, and a verdict
 * is not an edit of the chunk.
 */
import { type SQL, and, asc, eq, sql } from 'drizzle-orm';
import 'server-only';

import { chunkCheckPopulation } from '@/lib/content/check-population';
import {
  TEXT_CHECK_BATCH_SIZE,
  type TextCheckQueueReport,
  type TextCheckQueueRow,
  asTextCheckFailure,
  judgeTextQueue,
  textCheckRetryDueSql,
} from '@/lib/content/text-check-queue';
import { writeCheckVerdict } from '@/lib/content/write-check-verdict';
import { chunkEditRequests, chunkTextHashSql, chunkTextSql, chunks, db } from '@/lib/db';
import { captureError } from '@/lib/sentry/capture-error';

export type CheckUncheckedChunkTextsReport = TextCheckQueueReport;

/**
 * Judges up to `TEXT_CHECK_BATCH_SIZE` unchecked chunks, oldest first, and
 * records each verdict against the text that was judged. Stops early,
 * without counting a row as failed, when the check is not configured or its
 * daily budget is spent (see `judgeTextQueue`).
 */
export async function checkUncheckedChunkTexts(): Promise<CheckUncheckedChunkTextsReport> {
  return judgeChunks(await uncheckedChunks(), '[checkUncheckedChunkTexts]');
}

/**
 * Judges one chunk's title and description right after it is created or
 * edited. Meant to be called from the write's after-response work (Next.js
 * `after()`), never before the response: the write must not wait for the
 * service or fail with it.
 *
 * It is the cron's work for one row: the same queue condition (a chunk the
 * cron would skip is left alone), the same verdict and failure writes, the
 * same notification and Sentry warnings.
 * Never throws: an error is reported to Sentry and nothing else happens, and
 * a chunk left without a verdict is picked up by the next cron run.
 */
export async function checkChunkTextNow(chunkId: string): Promise<void> {
  try {
    await judgeChunks(await uncheckedChunks(eq(chunks.id, chunkId)), '[checkChunkTextNow]');
  } catch (error) {
    captureError(asTextCheckFailure(error), '[checkChunkTextNow] text check failed');
  }
}

/**
 * {@link checkChunkTextNow} for the chunk an edit request belongs to, for
 * the action that accepts a request: accepting writes the proposed title and
 * description onto the chunk, and that action is given the request's id, not
 * the chunk's. The chunk is found inside the queue's own query, so no id has
 * to travel back through the action's result. Never throws.
 */
export async function checkChunkTextOfEditRequestNow(requestId: string): Promise<void> {
  try {
    const ofRequest = sql`${chunks.id} = (select ${chunkEditRequests.chunkId} from ${chunkEditRequests} where ${chunkEditRequests.id} = ${requestId})`;
    await judgeChunks(await uncheckedChunks(ofRequest), '[checkChunkTextOfEditRequestNow]');
  } catch (error) {
    captureError(asTextCheckFailure(error), '[checkChunkTextOfEditRequestNow] text check failed');
  }
}

/** The head of the queue, oldest first, narrowed by `only` when given. */
function uncheckedChunks(only?: SQL): Promise<TextCheckQueueRow[]> {
  return db
    .select({ id: chunks.id, text: chunkTextSql() })
    .from(chunks)
    .where(
      and(
        chunkCheckPopulation(),
        sql`${chunks.contentCheckHash} IS DISTINCT FROM ${chunkTextHashSql()}`,
        textCheckRetryDueSql(chunks.contentCheckFailedAt),
        only
      )
    )
    .orderBy(asc(chunks.createdAt), asc(chunks.id))
    .limit(TEXT_CHECK_BATCH_SIZE);
}

/**
 * Judges `rows` and records each verdict, only while the chunk still has the
 * text that was judged. Besides the check's own columns the UPDATEs set only
 * `updated_at`, to itself.
 */
function judgeChunks(
  rows: readonly TextCheckQueueRow[],
  errorLabel: string
): Promise<CheckUncheckedChunkTextsReport> {
  return judgeTextQueue({
    rows,
    errorLabel,
    warnings: { flagged: 'chunk-text-check-flagged', failed: 'chunk-text-check-cron-failed' },
    writeFailure: async (row) => {
      await db
        .update(chunks)
        .set({ contentCheckFailedAt: sql`now()`, updatedAt: sql`${chunks.updatedAt}` })
        .where(and(eq(chunks.id, row.id), sql`${chunkTextSql()} = ${row.text}`));
    },
    writeVerdict: (row, result) =>
      writeCheckVerdict(result.verdict, 'chunk_text_flagged', (tx) =>
        tx
          .update(chunks)
          .set({
            contentCheckHash: chunkTextHashSql(),
            contentCheckVerdict: result.verdict,
            contentCheckCategories: result.verdict === 'flagged' ? result.categories : null,
            contentCheckFailedAt: null,
            updatedAt: sql`${chunks.updatedAt}`,
          })
          .where(and(eq(chunks.id, row.id), sql`${chunkTextSql()} = ${row.text}`))
          .returning({ id: chunks.id })
      ),
  });
}
