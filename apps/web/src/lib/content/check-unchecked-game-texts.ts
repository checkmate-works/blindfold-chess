/**
 * Published Game Text Check (公開対局の題名・説明の定期検査) — judges the
 * title and description of published games that have no verdict for their
 * current text, and records each verdict on the `games` row. Run every ten
 * minutes by `/api/cron/check-post-texts`, after the posts and before the
 * bios.
 *
 * @design Why published games are checked at all
 * The app shows other members' published games only when they are filtered,
 * which is what the app stores accept for content written by other users:
 * a game reaches another member in the app only when its current title and
 * description passed this check (`gameTextPassedSql()`), its author can be
 * named and blocked, neither member blocks the other, and the viewer has no
 * open report on it. The web shows a published game at once, as before.
 *
 * @design The same rules as the post check, not a second design
 * The rules are those of `check-unchecked-post-texts.ts`, whose module TSDoc
 * has the reasoning, and the loop is the shared `judgeTextQueue`:
 * - Publishing and editing never wait for the check, so publishing never
 *   fails because the external service is down (the write paths refuse
 *   only the site's own list of objectionable words). They answer first and
 *   then judge that one game in the request's after-response work (Next.js
 *   `after()`), through {@link checkGameTextNow}: the same query and the
 *   same verdict write as this job, for one row, so a game reaches the app
 *   seconds after it is written. When that work fails, times out or finds
 *   the budget spent, nothing is written and this job, every ten minutes,
 *   is what judges the game.
 * - Oldest first, {@link TEXT_CHECK_BATCH_SIZE} rows a run; the check's daily
 *   budget, shared with posts and bios, is what caps the cost.
 * - A verdict is recorded, never acted on: a `flagged` game stays published
 *   on the web and is only left out of the app. Taking it down is a
 *   moderator's decision (a `game` report's "Remove content").
 * - A row the service fails on is backed off for
 *   {@link TEXT_CHECK_RETRY_AFTER_HOURS} hours, and a run of failures ends
 *   the run.
 * - What reaches a person carries counts only, never a game id, author or
 *   text: the admin inbox notification written with each `flagged` verdict,
 *   and the Sentry warnings `game-text-check-flagged` and
 *   `game-text-check-cron-failed`.
 *
 * @design Which games are queued
 * Games anyone can see now (`publiclyVisible()`: not deleted, `status =
 * 'public'`) that have an author account. An account-less game is never shown
 * in the app — nobody could block its author — so judging it would spend the
 * budget on a verdict nothing reads; it is judged once an account claims it.
 * A deleted or non-public game leaves the queue, and one made public again
 * is judged then if its text has no verdict.
 *
 * @design One text per game, bound to its hash
 * The title and description are judged as one text, `gameTextSql()` (the
 * title, a newline, the description). The verdict is written with the hash
 * Postgres computes over that same expression (`gameTextHashSql()`), and
 * only while the row still has the text that was judged, so editing either
 * field puts the game back in the queue without the edit path resetting
 * anything, and a verdict can never be attached to a text that replaced the
 * one judged. Neither UPDATE touches any other column of `games`.
 */
import { type SQL, and, asc, eq, isNotNull, sql } from 'drizzle-orm';
import 'server-only';

import { notifyAdmins } from '@/lib/admin-notifications/notify';
import {
  TEXT_CHECK_BATCH_SIZE,
  TEXT_CHECK_RETRY_AFTER_HOURS,
  type TextCheckQueueReport,
  judgeTextQueue,
} from '@/lib/content/text-check-queue';
import { db, gameTextHashSql, gameTextSql, games } from '@/lib/db';
import { publiclyVisible } from '@/lib/db/games-visibility';
import { captureError } from '@/lib/sentry/capture-error';

export type CheckUncheckedGameTextsReport = TextCheckQueueReport;

/**
 * Judges up to {@link TEXT_CHECK_BATCH_SIZE} unchecked published games,
 * oldest first, and records each verdict against the text that was judged.
 * Stops early, without counting a row as failed, when the check is not
 * configured or its daily budget is spent (see `judgeTextQueue`).
 */
export async function checkUncheckedGameTexts(): Promise<CheckUncheckedGameTextsReport> {
  return judgeGames(await uncheckedGames(), '[checkUncheckedGameTexts]');
}

/**
 * Judges one published game's title and description right after it is
 * written, so that it reaches others in seconds rather than at the next cron
 * run. Meant to be called from the write's after-response work (Next.js
 * `after()`), never before the response: the write must not wait for the
 * service or fail with it.
 *
 * It is the cron's work for one row: the same queue condition (so a deleted,
 * non-public or account-less game, a game whose current text already has a
 * verdict, and a game inside its failure back-off are left alone), the same
 * verdict and failure writes, the same notification and Sentry warnings.
 * Never throws: an error is reported to Sentry and nothing else happens, and
 * a game left without a verdict is picked up by the next cron run.
 */
export async function checkGameTextNow(gameId: string): Promise<void> {
  try {
    await judgeGames(await uncheckedGames(eq(games.id, gameId)), '[checkGameTextNow]');
  } catch (error) {
    captureError(error, '[checkGameTextNow] text check failed');
  }
}

/** The head of the queue, oldest first, narrowed by `only` when given. */
function uncheckedGames(only?: SQL) {
  return db
    .select({ id: games.id, text: gameTextSql() })
    .from(games)
    .where(
      and(
        publiclyVisible(),
        isNotNull(games.authorId),
        sql`${games.contentCheckHash} IS DISTINCT FROM ${gameTextHashSql()}`,
        sql`(${games.contentCheckFailedAt} IS NULL OR ${games.contentCheckFailedAt} < now() - make_interval(hours => ${TEXT_CHECK_RETRY_AFTER_HOURS}))`,
        only
      )
    )
    .orderBy(asc(games.createdAt), asc(games.id))
    .limit(TEXT_CHECK_BATCH_SIZE);
}

/**
 * Judges `rows` and records each verdict, only while the game still has the
 * text that was judged. Neither UPDATE touches any other column of `games`.
 */
function judgeGames(
  rows: readonly { id: string; text: string }[],
  errorLabel: string
): Promise<CheckUncheckedGameTextsReport> {
  return judgeTextQueue({
    rows,
    errorLabel,
    warnings: { flagged: 'game-text-check-flagged', failed: 'game-text-check-cron-failed' },
    writeFailure: async (row) => {
      await db
        .update(games)
        .set({ contentCheckFailedAt: sql`now()` })
        .where(and(eq(games.id, row.id), sql`${gameTextSql()} = ${row.text}`));
    },
    writeVerdict: (row, verdict) =>
      db.transaction(async (tx) => {
        const written = await tx
          .update(games)
          .set({
            contentCheckHash: gameTextHashSql(),
            contentCheckVerdict: verdict,
            contentCheckFailedAt: null,
          })
          .where(and(eq(games.id, row.id), sql`${gameTextSql()} = ${row.text}`))
          .returning({ id: games.id });
        if (written.length === 0) return false;
        // As for a flagged post: the verdict and the notification asking a
        // moderator to read the game are written together.
        // TODO: a kind of its own ("Game flagged by the text check") belongs
        // in `ADMIN_NOTIFICATION_KINDS`; until it exists the post kind is
        // used so that a flagged game still reaches a moderator.
        if (verdict === 'flagged') await notifyAdmins(tx, { kind: 'post_text_flagged' });
        return true;
      }),
  });
}
