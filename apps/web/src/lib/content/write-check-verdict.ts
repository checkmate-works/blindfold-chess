import 'server-only';

import type { AdminNotificationKind } from '@/lib/admin-notifications/kinds';
import { notifyAdmins } from '@/lib/admin-notifications/notify';
import { db } from '@/lib/db';
import type { DbTx } from '@/lib/db/types';

/**
 * Records a content check's verdict and, when it is `flagged`, asks the
 * admins to look, in one transaction.
 *
 * Flagged content stays public until a person decides, so the verdict and
 * the notification asking for that decision must not exist without each
 * other. `update` is the job's own UPDATE, guarded so that it writes only
 * while the row still holds the content that was judged, and returning the
 * rows it wrote. No row means the content changed during the check: nothing
 * is notified and the result is `false`, so the job judges the new content on
 * its next run.
 */
export function writeCheckVerdict(
  verdict: 'passed' | 'flagged',
  flaggedKind: AdminNotificationKind,
  update: (tx: DbTx) => Promise<readonly unknown[]>
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const written = await update(tx);
    if (written.length === 0) return false;
    if (verdict === 'flagged') await notifyAdmins(tx, { kind: flaggedKind });
    return true;
  });
}
