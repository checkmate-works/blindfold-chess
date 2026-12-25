/**
 * Member Article Text Check (会員記事の定期検査) — judges the title, excerpt
 * and body of published member articles that have no verdict for their
 * current text, and records each verdict on the `articles` row: from the
 * cron ({@link checkUncheckedArticleTexts}), and for one article right after
 * it is published or saved ({@link checkArticleTextNow}).
 *
 * @design Why member articles are checked
 * A member article is published without review and read by everyone. The
 * app may show other members' text only when it is filtered, so an article
 * can be shown there only once its current text passed this check
 * (`articleTextPassedSql()`); and once anyone may write articles
 * (`MEMBER_ARTICLES_ALLOWED_USER_IDS=*`) the check is also what tells the
 * moderators that a published article needs a look. The web shows an article
 * at once, as before. Editorial articles are written by admins and are not
 * judged.
 *
 * @design The same rules as the game and chunk checks
 * Everything in `check-unchecked-chunk-texts.ts` holds here: publishing and
 * saving never wait for the check, the write's after-response work judges
 * the one article with the cron behind it, oldest first, a verdict is
 * recorded and never acted on (a `flagged` article stays published; taking
 * it down is a moderator's decision), a failing row is backed off, and only
 * counts reach the inbox and Sentry. Two things differ, both because an
 * article is long.
 *
 * @design A long body is judged in pieces
 * The judged text is `articleTextSql()`: the title, the excerpt and the
 * body's plain text, up to about 50,300 characters. One call to the service
 * carries 25,000 at most (`TEXT_CHECK_MAX_PIECE_CHARACTERS`), so the job
 * judges with `checkLongText`, which splits the text, reserves the units of
 * all pieces before the first call and stops at the first flagged piece.
 * One verdict is recorded for the whole text, bound to the hash of the whole
 * text, so the pieces are an internal matter of the check: nothing is
 * stored per piece, and an edit anywhere in the article makes all of it
 * unchecked.
 *
 * @design Five articles a run
 * {@link ARTICLE_TEXT_CHECK_BATCH_SIZE}, not the 25 of the other jobs. An
 * article can cost about 51 units and three calls where a post costs one of
 * each, so 25 in one run could reserve a fifth of the day's budget and keep
 * the run going for minutes, ahead of the bios that share the run and
 * behind every post, game and comment written meanwhile. Five a run is
 * still 720 articles a day, far more than are published.
 *
 * @design Which articles are queued
 * `articleCheckPopulation()`: member articles the public can open, with an
 * author account. A draft is not judged until it is published, so drafting
 * and autosaving cost nothing.
 *
 * Both UPDATEs set `updated_at` to itself: Drizzle refreshes it on every
 * UPDATE it builds unless the column is set explicitly, and `updated_at` is
 * the "last modified" date the article's page and metadata give.
 */
import { type SQL, and, asc, eq, sql } from 'drizzle-orm';
import 'server-only';

import { articleCheckPopulation } from '@/lib/content/check-population';
import { checkLongText } from '@/lib/content/text-check';
import {
  type TextCheckQueueReport,
  type TextCheckQueueRow,
  asTextCheckFailure,
  judgeTextQueue,
  textCheckRetryDueSql,
} from '@/lib/content/text-check-queue';
import { writeCheckVerdict } from '@/lib/content/write-check-verdict';
import { articleTextHashSql, articleTextSql, articles, db } from '@/lib/db';
import { captureError } from '@/lib/sentry/capture-error';

/** Articles judged per cron run; the module TSDoc says why it is not 25. */
export const ARTICLE_TEXT_CHECK_BATCH_SIZE = 5;

export type CheckUncheckedArticleTextsReport = TextCheckQueueReport;

/**
 * Judges up to {@link ARTICLE_TEXT_CHECK_BATCH_SIZE} unchecked published
 * member articles, oldest first, and records each verdict against the text
 * that was judged. Stops early, without counting a row as failed, when the
 * check is not configured or the day's budget cannot cover the next article
 * whole (see `judgeTextQueue` and `checkLongText`).
 */
export async function checkUncheckedArticleTexts(): Promise<CheckUncheckedArticleTextsReport> {
  return judgeArticles(await uncheckedArticles(), '[checkUncheckedArticleTexts]');
}

/**
 * Judges one member article right after it is published, or saved while
 * published. Meant to be called from the write's after-response work
 * (Next.js `after()`), never before the response: a long article is several
 * calls to the service.
 *
 * The cron's work for one row: an article the cron's queue would skip (a
 * draft, an editorial article, one already judged) is left alone, and a
 * service failure is recorded as the cron records it. Never throws: any
 * other error is reported to Sentry, nothing is written, and the next cron
 * run picks the article up.
 */
export async function checkArticleTextNow(articleId: string): Promise<void> {
  try {
    await judgeArticles(
      await uncheckedArticles(eq(articles.id, articleId)),
      '[checkArticleTextNow]'
    );
  } catch (error) {
    captureError(asTextCheckFailure(error), '[checkArticleTextNow] text check failed');
  }
}

/** The head of the queue, oldest first, narrowed by `only` when given. */
function uncheckedArticles(only?: SQL): Promise<TextCheckQueueRow[]> {
  return db
    .select({ id: articles.id, text: articleTextSql() })
    .from(articles)
    .where(
      and(
        articleCheckPopulation(),
        sql`${articles.contentCheckHash} IS DISTINCT FROM ${articleTextHashSql()}`,
        textCheckRetryDueSql(articles.contentCheckFailedAt),
        only
      )
    )
    .orderBy(asc(articles.createdAt), asc(articles.id))
    .limit(ARTICLE_TEXT_CHECK_BATCH_SIZE);
}

/**
 * Judges `rows` with `checkLongText` and records each verdict, only while
 * the article still has the text that was judged. Besides the check's own
 * columns the UPDATEs set only `updated_at`, to itself.
 */
function judgeArticles(
  rows: readonly TextCheckQueueRow[],
  errorLabel: string
): Promise<CheckUncheckedArticleTextsReport> {
  const sameText = (row: TextCheckQueueRow) =>
    and(eq(articles.id, row.id), sql`${articleTextSql()} = ${row.text}`);
  return judgeTextQueue({
    rows,
    errorLabel,
    check: checkLongText,
    warnings: { flagged: 'article-text-check-flagged', failed: 'article-text-check-cron-failed' },
    writeFailure: async (row) => {
      await db
        .update(articles)
        .set({ contentCheckFailedAt: sql`now()`, updatedAt: sql`${articles.updatedAt}` })
        .where(sameText(row));
    },
    writeVerdict: (row, result) =>
      writeCheckVerdict(result.verdict, 'article_text_flagged', (tx) =>
        tx
          .update(articles)
          .set({
            contentCheckHash: articleTextHashSql(),
            contentCheckVerdict: result.verdict,
            contentCheckCategories: result.verdict === 'flagged' ? result.categories : null,
            contentCheckFailedAt: null,
            updatedAt: sql`${articles.updatedAt}`,
          })
          .where(sameText(row))
          .returning({ id: articles.id })
      ),
  });
}
