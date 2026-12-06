import * as Sentry from '@sentry/nextjs';
import { and, eq, inArray, isNull, sql } from 'drizzle-orm';
import { Resend } from 'resend';
import 'server-only';

import { contentReports, db, reportNotificationBatches } from '@/lib/db';

type BatchInput = Pick<
  typeof reportNotificationBatches.$inferInsert,
  'payload' | 'newReportIds' | 'reminderReportIds'
>;

/** Persist the exact payload before sending; completion and report stamps commit together. */
export async function deliverReportDigest(
  input: BatchInput,
  apiKey: string,
  now: Date
): Promise<boolean> {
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
    if (input.newReportIds.length === 0 && input.reminderReportIds.length === 0) return null;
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
    const [created] = await tx
      .insert(reportNotificationBatches)
      .values({ ...input, createdAt: now })
      .returning();
    return created;
  });
  if (!batch) return false;
  // https://resend.com/changelog/idempotency-keys
  // Resend keeps idempotency keys for 24 hours. Stop before that window expires.
  if (now.getTime() - batch.createdAt.getTime() >= 23 * 60 * 60 * 1000) {
    Sentry.captureMessage('content-reports-delivery-needs-review', { level: 'error' });
    throw new Error('Report notification delivery requires operator reconciliation');
  }
  const { error } = await new Resend(apiKey).emails.send(batch.payload, {
    idempotencyKey: `content-reports/${batch.id}`,
  });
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
  return true;
}
