import { and, eq, isNull } from 'drizzle-orm';
import 'server-only';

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
 */
export async function recordSupporter(userId: string): Promise<void> {
  await db
    .update(profiles)
    .set({ supporterSince: new Date() })
    .where(and(eq(profiles.id, userId), isNull(profiles.supporterSince)));
}
