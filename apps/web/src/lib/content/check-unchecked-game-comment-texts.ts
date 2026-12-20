/**
 * Game Comment Text Check (対局コメントの検査) — judges the body of comments
 * on published games and records each verdict on the `game_comments` row:
 * one comment right after it is written or edited
 * ({@link checkGameCommentTextNow}), and every comment still without a
 * verdict for its current body every ten minutes
 * ({@link checkUncheckedGameCommentTexts}, run by `/api/cron/check-post-texts`
 * after the posts and published games and before the bios).
 *
 * @design Why comments are checked at all
 * The app shows comments written by other members only when they are
 * filtered, which is what the app stores accept for content written by other
 * users: a comment reaches another member in the app only when its current
 * body passed this check (`gameCommentTextPassedSql()`). The web shows a
 * comment at once, as before.
 *
 * @design Judged right after the response, with the cron behind it
 * Writing or editing a comment answers first and then judges that one
 * comment in the same request's after-response work (Next.js `after()`),
 * through {@link checkGameCommentTextNow}. The judgement is a single call to
 * the service, so the up-to-ten-minute delay of a cron-only check would come
 * from nothing but the cron's interval; running it after the response
 * removes that delay while keeping both reasons the post check gives for not
 * checking in the write path: a write never waits for the service, and never
 * fails because the service is down. Calling the check inside the write was
 * not done for those two reasons. When the after-response work fails, times
 * out, is cut off, or finds the daily budget spent, it writes nothing (or
 * only the failure back-off below) and the cron judges the comment on a later
 * run. The write paths still refuse only the site's own list of
 * objectionable words. Whether the after-response work can reach the
 * service's credentials can only be seen in production; the cron is what
 * makes that question harmless.
 *
 * @design One function for the cron and for one comment
 * {@link checkGameCommentTextNow} is the cron's work for one row: the same
 * queue condition, the same verdict and failure writes, the same
 * notification and Sentry warnings, so the two paths can never disagree
 * about what a verdict means or when a comment is judged again.
 *
 * @design The same rules as the post check, not a second design
 * The rules are those of `check-unchecked-post-texts.ts`, whose module TSDoc
 * has the reasoning, and the loop is the shared `judgeTextQueue`:
 * - Oldest first, {@link TEXT_CHECK_BATCH_SIZE} rows a run; the check's daily
 *   budget, shared with posts, games and bios, is what caps the cost.
 * - A verdict is recorded, never acted on: a `flagged` comment stays on the
 *   web and is only left out of the app. Taking it down is a moderator's
 *   decision.
 * - A row the service fails on is backed off for
 *   {@link TEXT_CHECK_RETRY_AFTER_HOURS} hours (`content_check_failed_at`),
 *   and a run of failures ends the run.
 * - What reaches a person carries counts only, never a comment id, author or
 *   text: the admin inbox notification written with each `flagged` verdict,
 *   and the Sentry warnings `game-comment-text-check-flagged` and
 *   `game-comment-text-check-cron-failed`.
 *
 * @design Which comments are queued
 * Live comments (not soft-deleted) on games anyone can see now
 * (`publiclyVisible()`: not deleted, `status = 'public'`). A comment on a
 * deleted or non-public game is shown nowhere, so judging it would spend the
 * budget on a verdict nothing reads; it is judged if the game is made public
 * again and its body has no verdict.
 *
 * @design The verdict is bound to the body, and is not an edit
 * The verdict is written with the hash Postgres computes over the body
 * (`gameCommentTextHashSql()`), and only while the row still has the body
 * that was judged, so an edit puts the comment back in the queue without the
 * edit path resetting anything, and a verdict can never be attached to a body
 * that replaced the one judged. Neither UPDATE moves `updated_at`: the web
 * and the app label a comment whose `updated_at` moved "(edited)", and
 * recording a check is not an edit.
 */
import { type SQL, and, asc, eq, isNull, sql } from 'drizzle-orm';
import 'server-only';

import { notifyAdmins } from '@/lib/admin-notifications/notify';
import {
  TEXT_CHECK_BATCH_SIZE,
  TEXT_CHECK_RETRY_AFTER_HOURS,
  type TextCheckQueueReport,
  type TextCheckQueueRow,
  judgeTextQueue,
} from '@/lib/content/text-check-queue';
import { db, gameCommentTextHashSql, gameComments, games } from '@/lib/db';
import { publiclyVisible } from '@/lib/db/games-visibility';
import { captureError } from '@/lib/sentry/capture-error';

export type CheckUncheckedGameCommentTextsReport = TextCheckQueueReport;

/**
 * Judges up to {@link TEXT_CHECK_BATCH_SIZE} unchecked comments on published
 * games, oldest first, and records each verdict against the body that was
 * judged. Stops early, without counting a row as failed, when the check is
 * not configured or its daily budget is spent (see `judgeTextQueue`).
 */
export async function checkUncheckedGameCommentTexts(): Promise<CheckUncheckedGameCommentTextsReport> {
  return judgeComments(await uncheckedComments(), '[checkUncheckedGameCommentTexts]');
}

/**
 * Judges one game comment right after it is written or edited, so that it
 * reaches others in seconds rather than at the next cron run. Meant to be
 * called from the write's after-response work (Next.js `after()`), never
 * before the response: the write must not wait for the service or fail
 * with it.
 *
 * The cron's work for one row (see the module TSDoc): a deleted comment, a
 * comment on a game that is not public, a comment whose current body already
 * has a verdict, and a comment inside its failure back-off are left alone.
 * A service failure is recorded in `content_check_failed_at` as the cron
 * records it. Never throws: any other error is reported to Sentry, nothing
 * is written, and the next cron run picks the comment up.
 */
export async function checkGameCommentTextNow(commentId: string): Promise<void> {
  try {
    await judgeComments(
      await uncheckedComments(eq(gameComments.id, commentId)),
      '[checkGameCommentTextNow]'
    );
  } catch (error) {
    captureError(error, '[checkGameCommentTextNow] text check failed');
  }
}

/** The head of the queue, oldest first, narrowed by `only` when given. */
function uncheckedComments(only?: SQL): Promise<TextCheckQueueRow[]> {
  return db
    .select({ id: gameComments.id, text: gameComments.body })
    .from(gameComments)
    .innerJoin(games, eq(games.id, gameComments.gameId))
    .where(
      and(
        isNull(gameComments.deletedAt),
        publiclyVisible(),
        sql`${gameComments.contentCheckHash} IS DISTINCT FROM ${gameCommentTextHashSql()}`,
        sql`(${gameComments.contentCheckFailedAt} IS NULL OR ${gameComments.contentCheckFailedAt} < now() - make_interval(hours => ${TEXT_CHECK_RETRY_AFTER_HOURS}))`,
        only
      )
    )
    .orderBy(asc(gameComments.createdAt), asc(gameComments.id))
    .limit(TEXT_CHECK_BATCH_SIZE);
}

/**
 * Judges `rows` and records each verdict, only while the comment still has
 * the body that was judged. Both UPDATEs set `updated_at` to itself: Drizzle
 * refreshes it on every UPDATE it builds unless the column is set explicitly,
 * and a moved `updated_at` would label the comment "(edited)".
 */
function judgeComments(
  rows: readonly TextCheckQueueRow[],
  errorLabel: string
): Promise<CheckUncheckedGameCommentTextsReport> {
  return judgeTextQueue({
    rows,
    errorLabel,
    warnings: {
      flagged: 'game-comment-text-check-flagged',
      failed: 'game-comment-text-check-cron-failed',
    },
    writeFailure: async (row) => {
      await db
        .update(gameComments)
        .set({
          contentCheckFailedAt: sql`now()`,
          updatedAt: sql`${gameComments.updatedAt}`,
        })
        .where(and(eq(gameComments.id, row.id), eq(gameComments.body, row.text)));
    },
    writeVerdict: (row, verdict) =>
      db.transaction(async (tx) => {
        const written = await tx
          .update(gameComments)
          .set({
            contentCheckHash: gameCommentTextHashSql(),
            contentCheckVerdict: verdict,
            contentCheckFailedAt: null,
            updatedAt: sql`${gameComments.updatedAt}`,
          })
          .where(and(eq(gameComments.id, row.id), eq(gameComments.body, row.text)))
          .returning({ id: gameComments.id });
        if (written.length === 0) return false;
        // As for a flagged post: the verdict and the notification asking a
        // moderator to read the comment are written together.
        // TODO: a kind of its own ("Game comment flagged by the text check")
        // belongs in `ADMIN_NOTIFICATION_KINDS`; until it exists the kind the
        // game check uses is used, so that a flagged comment still reaches a
        // moderator.
        if (verdict === 'flagged') await notifyAdmins(tx, { kind: 'post_text_flagged' });
        return true;
      }),
  });
}
