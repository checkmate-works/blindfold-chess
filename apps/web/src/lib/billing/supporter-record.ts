import { and, eq, isNull } from 'drizzle-orm';
import 'server-only';

import { notifyAdmins } from '@/lib/admin-notifications/notify';
import { db, profiles } from '@/lib/db';

/**
 * Record that `userId` has supported the site, unless they already have.
 *
 * Sets `profiles.supporter_since` the first time and leaves it alone after
 * that, so the column keeps the date of the first support whichever event
 * arrives first or twice. It is what makes a member eligible to choose a
 * supporter badge, and nothing else reads it: support still unlocks no
 * feature. A user without a profile row (signed in, never finished
 * registration) is not recorded, since they have no name to wear a badge
 * beside.
 *
 * The first support also puts a `new_supporter` notification in the admin
 * inbox, in the same transaction. Only the call that sets the column writes
 * it, so a redelivered webhook, a monthly renewal, a second one-time payment
 * or a return after cancelling adds none. If the notification cannot be
 * written the date is not either, and the error reaches the webhook route,
 * whose 500 makes Stripe deliver the event again.
 */
export async function recordSupporter(userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const recorded = await tx
      .update(profiles)
      .set({ supporterSince: new Date() })
      .where(and(eq(profiles.id, userId), isNull(profiles.supporterSince)))
      .returning({ id: profiles.id });
    if (recorded.length === 0) return;
    await notifyAdmins(tx, { kind: 'new_supporter', target: { type: 'user', id: userId } });
  });
}
