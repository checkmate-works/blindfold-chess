/**
 * Content check of avatars that were stored without one: avatars uploaded
 * before the check existed, and uploads made while it was not configured.
 * Run hourly by `/api/cron/check-avatars`.
 *
 * @design Record a verdict, never delete
 * A `flagged` avatar is recorded as such and stays where it is: the app's
 * leaderboard leaves it out (it sends only avatars whose `passed` verdict
 * matches the current URL) and the web shows it as before. Removing content
 * that has already been public is a decision a person makes from the
 * moderation runbook, not something a classifier does on its own, and a
 * false positive would otherwise make a member's avatar silently disappear.
 * What the run found reaches a person as the Sentry warning
 * `avatar-check-flagged`, carrying counts only — never a user id or URL,
 * which would put member data in Sentry.
 *
 * @design Bounded runs, resumable by construction
 * Each run takes at most {@link UNCHECKED_AVATAR_BATCH_SIZE} rows, oldest
 * profile first. "Unchecked" is `avatar_check_url IS DISTINCT FROM
 * avatar_url`, so a row leaves the queue exactly when a verdict is written
 * for its current URL, and a row whose avatar was replaced since its last
 * verdict re-enters it. With nothing unchecked the run is one query.
 *
 * A row that could not be judged (no object in Storage at the path its URL
 * names, a URL that names no file in the member's own folder, an image sharp
 * cannot decode, the service throwing) is counted in `failed`, left
 * unchecked, and retried by a later run; the run moves on to the next row.
 * Because such a row keeps its place at the head of the queue, a run whose
 * failures persist is reported as the Sentry warning
 * `avatar-check-cron-failed` (counts only), so a queue that has stopped
 * draining is noticed.
 */
import * as Sentry from '@sentry/nextjs';
import { and, asc, eq, sql } from 'drizzle-orm';
import 'server-only';
import sharp from 'sharp';

import { notifyAdmins } from '@/lib/admin-notifications/notify';
import { expireLeaderboards } from '@/lib/cache-expire';
import { avatarCheckPopulation } from '@/lib/content/check-population';
import { db, profiles } from '@/lib/db';
import { SHARP_DECODE_OPTIONS } from '@/lib/images/sharp-options';
import { captureError } from '@/lib/sentry/capture-error';
import { createAdminClient } from '@/lib/supabase/admin';
import {
  AvatarCheckBudgetExhaustedError,
  type AvatarCheckResult,
  checkAvatarImage,
} from '@/lib/users/avatar-check';
import { AVATAR_BUCKET, avatarObjectPathFromUrl } from '@/lib/users/avatar-storage';

/**
 * Rows judged per run. At one run an hour this clears 600 avatars a day,
 * well inside the check's site-wide daily budget, which member uploads share,
 * and keeps a run short even when every call waits for the service's timeout.
 */
export const UNCHECKED_AVATAR_BATCH_SIZE = 25;

/** JPEG quality of the copy sent to the check (the service takes no WebP). */
const CHECK_JPEG_QUALITY = 90;

export type CheckUncheckedAvatarsReport = {
  /** Rows taken from the queue and attempted this run. */
  checked: number;
  /** `passed` verdicts written. */
  passed: number;
  /** `flagged` verdicts written. */
  flagged: number;
  /** Rows that could not be judged and stay unchecked. */
  failed: number;
};

/**
 * Judges up to {@link UNCHECKED_AVATAR_BATCH_SIZE} unchecked avatars and
 * records each verdict against the URL that was judged.
 *
 * Stops early, without counting the row as failed, when the check is not
 * configured (a production deployment missing its AWS configuration) or its
 * site-wide daily budget is spent: neither is a fault of the row, and the
 * next run picks it up again. Local development and Preview judge against
 * the check's stub, so a run there writes the stub's verdicts.
 *
 * A verdict whose row was replaced while it was being judged is not written
 * (it is counted in `checked` only): the UPDATE matches the URL that was read,
 * so it can never attach this image's verdict to the image that replaced it.
 */
export async function checkUncheckedAvatars(): Promise<CheckUncheckedAvatarsReport> {
  const report: CheckUncheckedAvatarsReport = { checked: 0, passed: 0, flagged: 0, failed: 0 };

  const rows = await db
    .select({ id: profiles.id, avatarUrl: profiles.avatarUrl })
    .from(profiles)
    .where(
      and(
        avatarCheckPopulation(),
        sql`${profiles.avatarCheckUrl} IS DISTINCT FROM ${profiles.avatarUrl}`
      )
    )
    .orderBy(asc(profiles.createdAt), asc(profiles.id))
    .limit(UNCHECKED_AVATAR_BATCH_SIZE);
  if (rows.length === 0) return report;

  const storage = createAdminClient().storage.from(AVATAR_BUCKET);
  let serviceErrorReported = false;

  for (const row of rows) {
    if (!row.avatarUrl) continue;

    const jpeg = await loadAvatarJpeg(storage, row.id, row.avatarUrl);
    if (!jpeg) {
      report.checked++;
      report.failed++;
      continue;
    }

    let result: AvatarCheckResult;
    try {
      result = await checkAvatarImage(jpeg, 'cron');
    } catch (error) {
      // The spent budget was already raised as a Sentry warning by the
      // check; every later row would be refused the same way.
      if (error instanceof AvatarCheckBudgetExhaustedError) break;
      // One report per run: an outage fails every row the same way. The
      // error is the service's and carries neither the image nor the member.
      if (!serviceErrorReported) {
        captureError(error, '[checkUncheckedAvatars] avatar check failed');
        serviceErrorReported = true;
      }
      report.checked++;
      report.failed++;
      continue;
    }

    // Not configured: nothing can be judged this run, and no row is at fault.
    if (result.verdict === 'unconfigured') break;
    report.checked++;
    // The cron spends no per-member allowance, so this does not happen; a
    // row that is not judged stays unchecked like any other failure.
    if (result.verdict === 'rate_limited') {
      report.failed++;
      continue;
    }

    const avatarUrl = row.avatarUrl;
    const verdict = result.verdict;
    const labels = result.verdict === 'flagged' ? result.labels : null;
    // A flagged avatar is already public and stays so until a person
    // decides, so the verdict and the notification that asks for that
    // decision are written together. The notification names no member: the
    // moderator finds the flagged avatars from the page it links to.
    const wasWritten = await db.transaction(async (tx) => {
      const written = await tx
        .update(profiles)
        .set({
          avatarCheckUrl: avatarUrl,
          avatarCheckVerdict: verdict,
          avatarCheckLabels: labels,
        })
        .where(and(eq(profiles.id, row.id), eq(profiles.avatarUrl, avatarUrl)))
        .returning({ id: profiles.id });
      if (written.length === 0) return false;
      if (verdict === 'flagged') await notifyAdmins(tx, { kind: 'avatar_flagged' });
      return true;
    });
    if (!wasWritten) continue;

    if (result.verdict === 'passed') report.passed++;
    else report.flagged++;
  }

  // A pass adds an avatar to the app's leaderboard, which is served from a
  // cache shared by every viewer.
  if (report.passed > 0) expireLeaderboards();

  if (report.flagged > 0) {
    Sentry.captureMessage('avatar-check-flagged', {
      level: 'warning',
      extra: { flagged: report.flagged, checked: report.checked },
    });
  }
  if (report.failed > 0) {
    Sentry.captureMessage('avatar-check-cron-failed', {
      level: 'warning',
      extra: { failed: report.failed, checked: report.checked },
    });
  }

  return report;
}

type AvatarStorage = ReturnType<ReturnType<typeof createAdminClient>['storage']['from']>;

/**
 * The stored avatar as the JPEG the check accepts, or `null` when the URL
 * names no object in the member's folder, there is no object there, or it
 * cannot be decoded. The object read is the one the URL names (see
 * {@link avatarObjectPathFromUrl}): an avatar uploaded before the fixed
 * `avatar.webp` name is still stored under its original extension. The pixels
 * are the stored ones, not resized, so the image judged is the image shown;
 * the JPEG is flattened onto white because JPEG has no alpha.
 */
async function loadAvatarJpeg(
  storage: AvatarStorage,
  userId: string,
  avatarUrl: string
): Promise<Buffer | null> {
  const path = avatarObjectPathFromUrl(userId, avatarUrl);
  if (!path) return null;
  try {
    const { data, error } = await storage.download(path);
    if (error || !data) return null;
    return await sharp(Buffer.from(await data.arrayBuffer()), SHARP_DECODE_OPTIONS)
      .flatten({ background: { r: 255, g: 255, b: 255 } })
      .jpeg({ quality: CHECK_JPEG_QUALITY })
      .toBuffer();
  } catch {
    return null;
  }
}
