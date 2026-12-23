/**
 * Writing admin notifications (管理者通知の書き込み) — the one way a row
 * gets into, and is finished in, `admin_notifications`.
 *
 * The table's design (why an inbox, why email on top, why read and resolved
 * differ, why rows carry no content) is in the TSDoc of `adminNotifications`
 * in `@/lib/db/schema/admin-notifications`; the steps for adding a kind are
 * in `./kinds.ts`.
 */
import { and, eq, isNull, sql } from 'drizzle-orm';
import 'server-only';

import { adminNotifications } from '@/lib/db';
import type { DbTx, DbTxOrDb } from '@/lib/db/types';

import { ADMIN_NOTIFICATION_KINDS, type AdminNotificationKind } from './kinds';

export type AdminNotificationInput = {
  kind: AdminNotificationKind;
  /**
   * What the kind's link is keyed by, when it needs one. Leave it out when
   * the link does not need it: an id here is one more copy of an identifier
   * (see "Counts, kinds and links only" on the table).
   */
  target?: { type: string; id: string };
  /**
   * Required for a `tracked` kind, ignored for the others: identifies the
   * open work, so that a second event on it adds no row while the first is
   * unresolved. Build it with {@link adminNotificationDedupeKey}.
   */
  dedupeKey?: string;
};

/** The dedupe key of a `tracked` notification about one target. */
export function adminNotificationDedupeKey(scope: string, type: string, id: string): string {
  return `${scope}:${type}:${id.toLowerCase()}`;
}

/**
 * Puts one notification in the admin inbox. Returns whether a row was
 * written: `false` only for a `tracked` kind whose `dedupeKey` already has
 * an unresolved row.
 *
 * @design Called inside the transaction that records the event
 *
 * The first argument is that transaction. A notification written afterwards,
 * on its own, is lost whenever the process stops between the two writes, and
 * nothing would show that it is missing; written in the same transaction it
 * exists exactly when the event does. That is why notifications are never
 * derived from `user_activity_log`, which is written fire-and-forget and
 * loses rows by design. The base `db` is accepted for callers that have no
 * transaction to join, because the event happened outside the database and
 * is reported after the fact: a Stripe call that failed, a contact form
 * message handed to the email provider.
 *
 * Nothing here sends anything. The email is built later from the rows, by
 * `deliverAdminDigests`, so no caller waits on an email provider and a burst
 * of events becomes one email.
 *
 * @design A tracked kind takes a lock on its key
 *
 * For a `tracked` kind the insert and {@link resolveAdminNotification} both
 * first take `pg_advisory_xact_lock` on the dedupe key. Without it, an event
 * arriving while the same work is being resolved could meet the old row
 * before the resolving transaction commits: `ON CONFLICT DO NOTHING` does
 * not wait for that transaction, so it would write nothing, the old row
 * would then be resolved, and the new event would have no notification at
 * all. With the lock, the later of the two runs its statement after the
 * earlier has committed and sees its result.
 */
export async function notifyAdmins(
  executor: DbTxOrDb,
  input: AdminNotificationInput
): Promise<boolean> {
  const definition = ADMIN_NOTIFICATION_KINDS[input.kind];
  const tracked = definition.resolution === 'tracked';
  if (tracked && !input.dedupeKey) {
    throw new Error(`Admin notification kind ${input.kind} needs a dedupeKey`);
  }
  const dedupeKey = tracked ? (input.dedupeKey ?? null) : null;
  const values = {
    kind: input.kind,
    urgency: definition.urgency,
    dedupeKey,
    targetType: input.target?.type ?? null,
    targetId: input.target?.id ?? null,
    // A kind with no end to wait for is finished the moment it is written.
    resolvedAt: tracked ? null : sql`now()`,
  };

  if (dedupeKey === null) {
    await executor.insert(adminNotifications).values(values);
    return true;
  }

  const insert = async (tx: DbTx): Promise<boolean> => {
    await lockDedupeKey(tx, dedupeKey);
    const inserted = await tx
      .insert(adminNotifications)
      .values(values)
      .onConflictDoNothing({
        target: adminNotifications.dedupeKey,
        where: isNull(adminNotifications.resolvedAt),
      })
      .returning({ id: adminNotifications.id });
    return inserted.length > 0;
  };
  // A transaction-scoped lock needs a transaction; inside the caller's this
  // is a savepoint, and the lock is held until the caller's commits.
  return executor.transaction(insert);
}

/**
 * Records that the work a `tracked` notification stands for is finished:
 * the row is resolved and, if nobody had read it, marked read, so it leaves
 * the bell's count without anyone clicking it. Does nothing when no
 * unresolved row has the key. Call it in the transaction that finishes the
 * work, after the write that finishes it, and only when the work is really
 * finished (for a reported target: no open report is left on it); the lock
 * it takes is what makes that check safe against an event arriving at the
 * same moment (see {@link notifyAdmins}).
 *
 * `isFinished` is evaluated after the lock is taken, so it sees every event
 * that was committed before this transaction got the lock.
 */
export async function resolveAdminNotification(
  tx: DbTx,
  dedupeKey: string,
  isFinished: () => Promise<boolean>
): Promise<void> {
  await lockDedupeKey(tx, dedupeKey);
  if (!(await isFinished())) return;
  await tx
    .update(adminNotifications)
    .set({
      resolvedAt: sql`now()`,
      readAt: sql`coalesce(${adminNotifications.readAt}, now())`,
    })
    .where(and(eq(adminNotifications.dedupeKey, dedupeKey), isNull(adminNotifications.resolvedAt)));
}

async function lockDedupeKey(tx: DbTx, dedupeKey: string): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${'admin_notification:' + dedupeKey}, 0))`
  );
}
