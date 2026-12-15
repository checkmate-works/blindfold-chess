import * as Sentry from '@sentry/nextjs';
import { and, count, eq, gt, inArray, isNull, lte, sql } from 'drizzle-orm';
import { Resend } from 'resend';
import 'server-only';

import { contentReports, db, reportNotificationBatches, userBlocks } from '@/lib/db';
import type { DbTx } from '@/lib/db/types';

/**
 * How far behind the clock the block window ends. `user_blocks.created_at`
 * is the time the blocking transaction began, and the row becomes visible
 * only when that transaction commits. A window ending exactly now could
 * therefore close over a block that is still committing: this run would not
 * see it, and the next run would start after its timestamp and never count
 * it. Ending the window a minute in the past leaves that block for the next
 * digest instead. A minute is far longer than the block transaction (one
 * insert and one delete) and also absorbs a small difference between this
 * server's clock and the database's.
 */
export const BLOCK_WINDOW_LAG_MS = 60 * 1000;

/**
 * Where the block window starts when no earlier batch recorded one: on the
 * first run after this feature shipped, or after the batch table was emptied.
 * Bounded so that first digest does not announce every block ever made as
 * new. A day rather than the hour between two runs, because a batch is
 * written only when there is something to send: with a one-hour window, a
 * block made in the last minute before a quiet run would fall between that
 * run's window and the next one's whenever the cron fired a little late.
 * Within a day the block itself causes a batch, which then carries the
 * boundary forward.
 */
export const BLOCK_FIRST_WINDOW_MS = 24 * 60 * 60 * 1000;

type DigestEmail = { subject: string; html: string };

export type ReportDigestInput = {
  from: string;
  to: string;
  /** Open reports no digest has counted, as read by the caller before the lock. */
  newReportIds: string[];
  /** Open reports due their one reminder, as read by the caller before the lock. */
  reminderReportIds: string[];
  /**
   * Subject and body for a new batch. Called with the number of new blocks,
   * which is only known once the lock is held, and not called at all when a
   * pending batch is resent.
   */
  buildEmail: (newBlockCount: number) => DigestEmail;
};

export type ReportDigestDelivery = {
  /** True only when Resend accepted the email and the batch was completed. */
  sent: boolean;
  /** Blocks counted by the batch this call sent; 0 when it sent none. */
  newBlockCount: number;
};

/**
 * Send the moderators' digest through a durable batch: persist the exact
 * payload before sending; completion and report stamps commit together.
 *
 * @design New blocks are counted by a time window kept in the batch payload
 *
 * A report is marked as counted on its own row (`notified_at`). A block has
 * no such column, and one cannot be added without a migration, so what has
 * been counted is recorded as a boundary instead: each new batch stores, in
 * `payload.blocks`, the number of blocks it counted and the upper bound
 * `countedUntil` of the window it counted them in. The next batch counts the
 * rows of `user_blocks` with `created_at` in `(previous countedUntil, new
 * countedUntil]`. The windows of successive batches touch and never overlap,
 * so no block is counted twice and none is skipped.
 *
 * The count is taken inside the transaction that holds the advisory lock and
 * inserts the batch. Two concurrent runs therefore cannot both count the
 * same window: the second finds the first one's pending batch and resends
 * it. A pending batch is resent as stored, block count included, which keeps
 * a retry byte-for-byte the email Resend's idempotency key was issued for.
 *
 * The boundary lives in batches rather than in a row of its own, so it moves
 * only when a batch is written. A run with nothing to send writes none, and
 * the next run's window simply reaches further back. If an operator deletes
 * a pending batch that was never delivered, its window is counted again by
 * the next batch, which is what should happen to blocks nobody was told
 * about.
 *
 * A block that was lifted before the digest ran has no row left and is not
 * counted. The digest reports blocks that stand, not every press of the
 * button; the admin Activity Log keeps both the block and the unblock.
 */
export async function deliverReportDigest(
  input: ReportDigestInput,
  apiKey: string,
  now: Date
): Promise<ReportDigestDelivery> {
  const batch = await db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended('content_report_digest', 0))`
    );
    const [pending] = await tx
      .select()
      .from(reportNotificationBatches)
      .where(isNull(reportNotificationBatches.sentAt))
      .limit(1);
    if (pending) return pending;
    const blocks = await countNewBlocks(tx, now);
    if (
      input.newReportIds.length === 0 &&
      input.reminderReportIds.length === 0 &&
      blocks.count === 0
    )
      return null;
    // Re-read eligibility after taking the lock, using the caller's candidate IDs.
    for (const [ids, stamp] of [
      [input.newReportIds, contentReports.notifiedAt],
      [input.reminderReportIds, contentReports.remindedAt],
    ] as const) {
      if (ids.length === 0) continue;
      const eligible = await tx
        .select({ id: contentReports.id })
        .from(contentReports)
        .where(
          and(inArray(contentReports.id, ids), eq(contentReports.status, 'open'), isNull(stamp))
        );
      if (eligible.length !== ids.length) return null;
    }
    const email = input.buildEmail(blocks.count);
    const [created] = await tx
      .insert(reportNotificationBatches)
      .values({
        payload: {
          from: input.from,
          to: input.to,
          subject: email.subject,
          html: email.html,
          blocks: { count: blocks.count, countedUntil: blocks.countedUntil.toISOString() },
        },
        newReportIds: input.newReportIds,
        reminderReportIds: input.reminderReportIds,
        createdAt: now,
      })
      .returning();
    return created;
  });
  if (!batch) return { sent: false, newBlockCount: 0 };
  // https://resend.com/changelog/idempotency-keys
  // Resend keeps idempotency keys for 24 hours. Stop before that window expires.
  if (now.getTime() - batch.createdAt.getTime() >= 23 * 60 * 60 * 1000) {
    Sentry.captureMessage('content-reports-delivery-needs-review', { level: 'error' });
    throw new Error('Report notification delivery requires operator reconciliation');
  }
  // Only the email fields go to Resend; `blocks` is this module's bookkeeping.
  const { from, to, subject, html } = batch.payload;
  const { error } = await new Resend(apiKey).emails.send(
    { from, to, subject, html },
    { idempotencyKey: `content-reports/${batch.id}` }
  );
  if (error) throw new Error(`Content-report digest send failed: ${error.message}`);
  await db.transaction(async (tx) => {
    if (batch.newReportIds.length)
      await tx
        .update(contentReports)
        .set({ notifiedAt: now })
        .where(
          and(inArray(contentReports.id, batch.newReportIds), isNull(contentReports.notifiedAt))
        );
    if (batch.reminderReportIds.length)
      await tx
        .update(contentReports)
        .set({ remindedAt: now })
        .where(
          and(
            inArray(contentReports.id, batch.reminderReportIds),
            isNull(contentReports.remindedAt)
          )
        );
    await tx
      .update(reportNotificationBatches)
      .set({ sentAt: now })
      .where(eq(reportNotificationBatches.id, batch.id));
  });
  return { sent: true, newBlockCount: batch.payload.blocks?.count ?? 0 };
}

/**
 * The blocks no batch has counted yet, and the boundary a batch counting
 * them must record. Call it only while holding the digest's advisory lock,
 * after establishing that no batch is pending: otherwise a concurrent run
 * could count the same window.
 */
async function countNewBlocks(tx: DbTx, now: Date): Promise<{ count: number; countedUntil: Date }> {
  // Every `countedUntil` is written by `Date#toISOString`, whose fixed-width
  // UTC format sorts as text in chronological order, so max() over the text
  // is the latest boundary. Batches from before blocks were counted have no
  // `blocks` key and drop out.
  const [previous] = await tx
    .select({
      countedUntil: sql<
        string | null
      >`max(${reportNotificationBatches.payload} -> 'blocks' ->> 'countedUntil')`,
    })
    .from(reportNotificationBatches)
    .where(sql`${reportNotificationBatches.payload} -> 'blocks' is not null`);

  const lagged = new Date(now.getTime() - BLOCK_WINDOW_LAG_MS);
  const recorded = previous?.countedUntil ? new Date(previous.countedUntil) : null;
  const since =
    recorded && !Number.isNaN(recorded.getTime())
      ? recorded
      : new Date(lagged.getTime() - BLOCK_FIRST_WINDOW_MS);
  // A run started by hand right after another can have a lagged bound behind
  // the recorded one. The boundary never moves backwards: that would let the
  // batch after this one count the stretch in between a second time.
  const countedUntil = lagged > since ? lagged : since;

  const [row] = await tx
    .select({ count: count() })
    .from(userBlocks)
    .where(and(gt(userBlocks.createdAt, since), lte(userBlocks.createdAt, countedUntil)));
  return { count: Number(row?.count ?? 0), countedUntil };
}
