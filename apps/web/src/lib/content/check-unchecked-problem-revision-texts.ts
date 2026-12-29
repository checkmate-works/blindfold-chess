/**
 * Problem Revision Text Check (問題の編集履歴の定期検査) — judges the text held
 * by the rows of a problem's edit history (`position_content_revisions`)
 * that have no verdict, and records each verdict on the row: from the cron
 * ({@link checkUncheckedProblemRevisionTexts}), and for one problem right
 * after it is written ({@link checkProblemRevisionTextsNow}).
 *
 * @design Why the history is checked
 * The app shows a problem's edit history to other members, and with it the
 * titles, descriptions and notes the problem used to have. The app may show
 * other members' text only when it is filtered, and the problem check
 * (`check-unchecked-problem-texts.ts`) judges the current text only: a text
 * that was replaced before it was judged, or that was flagged and then
 * edited away, is still in the history. So the app shows another member's
 * words from a row only when that row passed this check. The web shows the
 * whole history at once, as before.
 *
 * @design The same rules as the problem check
 * An edit never waits for the check; the write's after-response work judges
 * that problem's rows with the cron behind it, oldest first; a verdict is
 * recorded and never acted on; a failing row is backed off for
 * `TEXT_CHECK_RETRY_AFTER_HOURS`; a spent budget or a missing configuration
 * stops the run; and only counts reach the inbox and Sentry. The reasons are
 * in `check-unchecked-post-texts.ts`. The rows are
 * `problemRevisionCheckPopulation()`.
 *
 * @design Each row is judged itself
 * Two cheaper ways were not taken:
 * - Copying the problem's verdict to the row when an edit is saved. It saves
 *   calls, but a row written before this check existed, and a row whose
 *   problem was edited again before its text was judged, would stay
 *   unjudged for ever.
 * - Judging the history as part of the problem's text. One flagged text in
 *   the past would then keep the whole problem out of the app even after its
 *   author had corrected it.
 *
 * @design No hash of the judged text
 * The other jobs bind a verdict to its text with a hash because the text can
 * be edited. A row of the history is append-only, so "unchecked" is simply
 * `content_check_verdict IS NULL`, and the UPDATEs match that instead of the
 * text: when the cron and the after-response work judge one row at the same
 * time, only the first verdict is written, and only it notifies. The table
 * has no `updated_at` to preserve either.
 *
 * @design Rows older than the check need no migration
 * They have no verdict, so they are in the queue like any other, and the
 * cron works through them `TEXT_CHECK_BATCH_SIZE` a run.
 *
 * @design One call per row
 * A row holds at most two versions of a problem's text: title (255
 * characters), description (5,000) and 20 notes of 280, before and after,
 * about 22,000 characters with the newlines. That is within what one call to
 * the service carries (`TEXT_CHECK_MAX_PIECE_CHARACTERS`, 25,000), so the
 * text is never cut into pieces.
 */
import { type SQL, and, asc, eq, isNull, sql } from 'drizzle-orm';
import 'server-only';

import { problemRevisionCheckPopulation } from '@/lib/content/check-population';
import {
  TEXT_CHECK_BATCH_SIZE,
  type TextCheckQueueReport,
  type TextCheckQueueRow,
  asTextCheckFailure,
  judgeTextQueue,
  textCheckRetryDueSql,
} from '@/lib/content/text-check-queue';
import { writeCheckVerdict } from '@/lib/content/write-check-verdict';
import { db, positionContentRevisions, problemRevisionTextSql } from '@/lib/db';
import { captureError } from '@/lib/sentry/capture-error';

export type CheckUncheckedProblemRevisionTextsReport = TextCheckQueueReport;

/**
 * Judges up to `TEXT_CHECK_BATCH_SIZE` unchecked rows of the edit history,
 * oldest first, and records each verdict. Stops early, without counting a
 * row as failed, when the check is not configured or its daily budget is
 * spent (see `judgeTextQueue`).
 */
export async function checkUncheckedProblemRevisionTexts(): Promise<CheckUncheckedProblemRevisionTextsReport> {
  return judgeRevisions(await uncheckedRevisions(), '[checkUncheckedProblemRevisionTexts]');
}

/**
 * Judges the unchecked rows of one problem's edit history right after the
 * problem is written. Meant to be called from the write's after-response
 * work (Next.js `after()`), never before the response: the write must not
 * wait for the service or fail with it.
 *
 * It is the cron's work narrowed to one problem, so a problem without
 * history, or whose rows are all judged, costs one query. Never throws: an
 * error is reported to Sentry and the next cron run picks the rows up.
 */
export async function checkProblemRevisionTextsNow(positionId: string): Promise<void> {
  try {
    await judgeRevisions(
      await uncheckedRevisions(eq(positionContentRevisions.positionId, positionId)),
      '[checkProblemRevisionTextsNow]'
    );
  } catch (error) {
    captureError(asTextCheckFailure(error), '[checkProblemRevisionTextsNow] text check failed');
  }
}

/** The head of the queue, oldest first, narrowed by `only` when given. */
function uncheckedRevisions(only?: SQL): Promise<TextCheckQueueRow[]> {
  return db
    .select({ id: positionContentRevisions.id, text: problemRevisionTextSql() })
    .from(positionContentRevisions)
    .where(
      and(
        problemRevisionCheckPopulation(),
        isNull(positionContentRevisions.contentCheckVerdict),
        textCheckRetryDueSql(positionContentRevisions.contentCheckFailedAt),
        only
      )
    )
    .orderBy(asc(positionContentRevisions.createdAt), asc(positionContentRevisions.id))
    .limit(TEXT_CHECK_BATCH_SIZE);
}

/** Judges `rows` and records each verdict, only while the row has none. */
function judgeRevisions(
  rows: readonly TextCheckQueueRow[],
  errorLabel: string
): Promise<CheckUncheckedProblemRevisionTextsReport> {
  const stillUnchecked = (row: TextCheckQueueRow) =>
    and(
      eq(positionContentRevisions.id, row.id),
      isNull(positionContentRevisions.contentCheckVerdict)
    );
  return judgeTextQueue({
    rows,
    errorLabel,
    warnings: {
      flagged: 'problem-revision-text-check-flagged',
      failed: 'problem-revision-text-check-cron-failed',
    },
    writeFailure: async (row) => {
      await db
        .update(positionContentRevisions)
        .set({ contentCheckFailedAt: sql`now()` })
        .where(stillUnchecked(row));
    },
    writeVerdict: (row, result) =>
      writeCheckVerdict(result.verdict, 'problem_revision_text_flagged', (tx) =>
        tx
          .update(positionContentRevisions)
          .set({
            contentCheckVerdict: result.verdict,
            contentCheckCategories: result.verdict === 'flagged' ? result.categories : null,
            contentCheckFailedAt: null,
          })
          .where(stillUnchecked(row))
          .returning({ id: positionContentRevisions.id })
      ),
  });
}
