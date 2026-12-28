/**
 * Puzzle Text Check (パズルの題名・説明・手の解説の定期検査) — judges what a
 * member wrote on a puzzle that has no verdict for its current text, and
 * records each verdict on the `positions` row: from the cron
 * ({@link checkUncheckedPuzzleTexts}), and for one puzzle right after it is
 * written ({@link checkPuzzleTextNow}).
 *
 * @design Why puzzles are checked
 * A puzzle's title, description and move notes are written by a member and
 * read by everyone. The app may show other members' text only when it is
 * filtered, which is what the app stores accept for content written by other
 * users, so the app lists another member's puzzle only once its current text
 * passed this check (`puzzleTextPassedSql()`) or an operator featured it.
 * The web shows a puzzle at once, as before.
 *
 * @design The same rules as the chunk check
 * Everything in `check-unchecked-chunk-texts.ts` holds here: creating and
 * editing never wait for the check, the write's after-response work judges
 * that one puzzle with the cron behind it, a verdict is recorded and never
 * acted on, a failing row is backed off, and what reaches a person carries
 * counts only. The rows are `puzzleCheckPopulation()`.
 *
 * @design One text per puzzle, bound to its hash
 * The title, the description and the notes are judged as one text,
 * `puzzleTextSql()`, because they are shown together or not at all. The
 * notes are in another table (`puzzle_solutions`); the hash is computed over
 * them too, so an edit of a note alone also returns the puzzle to the queue.
 * At its longest that text is about 11,000 characters, which one call to the
 * service carries whole.
 *
 * Both UPDATEs set `updated_at` to itself: Drizzle refreshes it on every
 * UPDATE it builds unless the column is set explicitly, and a verdict is not
 * an edit of the puzzle.
 */
import { type SQL, and, asc, eq, sql } from 'drizzle-orm';
import 'server-only';

import { puzzleCheckPopulation } from '@/lib/content/check-population';
import {
  TEXT_CHECK_BATCH_SIZE,
  type TextCheckQueueReport,
  type TextCheckQueueRow,
  asTextCheckFailure,
  judgeTextQueue,
  textCheckRetryDueSql,
} from '@/lib/content/text-check-queue';
import { writeCheckVerdict } from '@/lib/content/write-check-verdict';
import { db, positions, puzzleTextHashSql, puzzleTextSql } from '@/lib/db';
import { captureError } from '@/lib/sentry/capture-error';

export type CheckUncheckedPuzzleTextsReport = TextCheckQueueReport;

/**
 * Judges up to `TEXT_CHECK_BATCH_SIZE` unchecked puzzles, oldest first, and
 * records each verdict against the text that was judged. Stops early,
 * without counting a row as failed, when the check is not configured or its
 * daily budget is spent (see `judgeTextQueue`).
 */
export async function checkUncheckedPuzzleTexts(): Promise<CheckUncheckedPuzzleTextsReport> {
  return judgePuzzles(await uncheckedPuzzles(), '[checkUncheckedPuzzleTexts]');
}

/**
 * Judges one puzzle right after it is created or edited. Meant to be called
 * from the write's after-response work (Next.js `after()`), never before the
 * response: the write must not wait for the service or fail with it.
 *
 * It is the cron's work for one row, so an id the queue does not hold (a
 * position-memory problem, a deleted puzzle, one already judged) is left
 * alone. Never throws: an error is reported to Sentry and the next cron run
 * picks the puzzle up.
 */
export async function checkPuzzleTextNow(puzzleId: string): Promise<void> {
  try {
    await judgePuzzles(await uncheckedPuzzles(eq(positions.id, puzzleId)), '[checkPuzzleTextNow]');
  } catch (error) {
    captureError(asTextCheckFailure(error), '[checkPuzzleTextNow] text check failed');
  }
}

/** The head of the queue, oldest first, narrowed by `only` when given. */
function uncheckedPuzzles(only?: SQL): Promise<TextCheckQueueRow[]> {
  return db
    .select({ id: positions.id, text: puzzleTextSql() })
    .from(positions)
    .where(
      and(
        puzzleCheckPopulation(),
        sql`${positions.contentCheckHash} IS DISTINCT FROM ${puzzleTextHashSql()}`,
        textCheckRetryDueSql(positions.contentCheckFailedAt),
        only
      )
    )
    .orderBy(asc(positions.createdAt), asc(positions.id))
    .limit(TEXT_CHECK_BATCH_SIZE);
}

/**
 * Judges `rows` and records each verdict, only while the puzzle still has
 * the text that was judged. Besides the check's own columns the UPDATEs set
 * only `updated_at`, to itself.
 */
function judgePuzzles(
  rows: readonly TextCheckQueueRow[],
  errorLabel: string
): Promise<CheckUncheckedPuzzleTextsReport> {
  return judgeTextQueue({
    rows,
    errorLabel,
    warnings: { flagged: 'puzzle-text-check-flagged', failed: 'puzzle-text-check-cron-failed' },
    writeFailure: async (row) => {
      await db
        .update(positions)
        .set({ contentCheckFailedAt: sql`now()`, updatedAt: sql`${positions.updatedAt}` })
        .where(and(eq(positions.id, row.id), sql`${puzzleTextSql()} = ${row.text}`));
    },
    writeVerdict: (row, result) =>
      writeCheckVerdict(result.verdict, 'puzzle_text_flagged', (tx) =>
        tx
          .update(positions)
          .set({
            contentCheckHash: puzzleTextHashSql(),
            contentCheckVerdict: result.verdict,
            contentCheckCategories: result.verdict === 'flagged' ? result.categories : null,
            contentCheckFailedAt: null,
            updatedAt: sql`${positions.updatedAt}`,
          })
          .where(and(eq(positions.id, row.id), sql`${puzzleTextSql()} = ${row.text}`))
          .returning({ id: positions.id })
      ),
  });
}
