/**
 * Bio Text Check (自己紹介文の定期検査) — judges the bios of members that
 * have no verdict for their current text and records each verdict on the
 * profile. Run every ten minutes by `/api/cron/check-post-texts`, after the
 * posts, out of the same daily budget.
 *
 * @description
 * A bio is shown to other members in the app only once this check has passed
 * its current text (`profileBioPassedSql()`), as a comment under an
 * announcement is; the web shows it as before. The block list
 * (`containsObjectionableText`) has already refused the worst terms when the
 * bio was saved (`readBio`); this check is the classifier that the app
 * stores ask of user content shown in an app.
 *
 * The loop is the post check's (`judgeTextQueue`), and so is the reasoning
 * behind it — only this job checks, never the write paths; a verdict is
 * recorded, never acted on; the verdict is bound to the text it judged; a
 * failing row backs off: see `@/lib/content/check-unchecked-post-texts`.
 *
 * @design Posts first, bios after, one budget
 * The cron judges posts before bios, so a day whose budget runs out leaves
 * bios waiting rather than posts: a post is read by many in one place, a bio
 * only by someone who opens a profile. The bios written before this check
 * existed are judged over the first days the same way, oldest profile first,
 * as the budget allows.
 *
 * @design Banned and deleted members are skipped
 * A banned member's profile is not shown, and a deleted one has no bio; a
 * lifted ban puts the bio back in the queue on its own.
 *
 * @design `updated_at` moves
 * `profiles.updated_at` is refreshed by a database trigger on every UPDATE,
 * which a verdict cannot opt out of as a post's can. Nothing shows a
 * profile's `updated_at` as an edit; the avatar check's cron moves it the
 * same way.
 */
import { and, asc, eq, isNotNull, isNull, sql } from 'drizzle-orm';
import 'server-only';

import { notifyAdmins } from '@/lib/admin-notifications/notify';
import {
  TEXT_CHECK_BATCH_SIZE,
  TEXT_CHECK_RETRY_AFTER_HOURS,
  type TextCheckQueueReport,
  judgeTextQueue,
} from '@/lib/content/text-check-queue';
import { db, profileBioHashSql, profiles } from '@/lib/db';

/**
 * Judges up to `TEXT_CHECK_BATCH_SIZE` unchecked bios, oldest profile
 * first, and records each verdict against the text that was judged. A
 * verdict whose bio was edited while it was being judged is not written.
 */
export async function checkUncheckedBios(): Promise<TextCheckQueueReport> {
  const rows = await db
    .select({ id: profiles.id, text: sql<string>`${profiles.bio}` })
    .from(profiles)
    .where(
      and(
        isNotNull(profiles.bio),
        isNull(profiles.deletedAt),
        isNull(profiles.bannedAt),
        sql`${profiles.bioCheckHash} IS DISTINCT FROM ${profileBioHashSql()}`,
        sql`(${profiles.bioCheckFailedAt} IS NULL OR ${profiles.bioCheckFailedAt} < now() - make_interval(hours => ${TEXT_CHECK_RETRY_AFTER_HOURS}))`
      )
    )
    .orderBy(asc(profiles.createdAt), asc(profiles.id))
    .limit(TEXT_CHECK_BATCH_SIZE);

  return judgeTextQueue({
    rows,
    errorLabel: '[checkUncheckedBios]',
    warnings: { flagged: 'bio-check-flagged', failed: 'bio-check-cron-failed' },
    writeFailure: async (row) => {
      await db
        .update(profiles)
        .set({ bioCheckFailedAt: sql`now()` })
        .where(and(eq(profiles.id, row.id), eq(profiles.bio, row.text)));
    },
    writeVerdict: (row, result) =>
      db.transaction(async (tx) => {
        const written = await tx
          .update(profiles)
          .set({
            bioCheckHash: profileBioHashSql(),
            bioCheckVerdict: result.verdict,
            bioCheckCategories: result.verdict === 'flagged' ? result.categories : null,
            bioCheckFailedAt: null,
          })
          .where(and(eq(profiles.id, row.id), eq(profiles.bio, row.text)))
          .returning({ id: profiles.id });
        if (written.length === 0) return false;
        // As for a flagged post: the verdict and the notification asking a
        // moderator to read the bio are written together.
        if (result.verdict === 'flagged') await notifyAdmins(tx, { kind: 'bio_flagged' });
        return true;
      }),
  });
}
