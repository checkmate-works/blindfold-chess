import { eq } from 'drizzle-orm';
import 'server-only';

import { db, positionDrafts } from '@/lib/db';

/**
 * Deletes every position draft of `userId`, at account deletion. A draft is
 * work only its author ever sees, so there is no reason to keep it through the
 * grace period; the FK's `ON DELETE CASCADE` at the purge is only the backstop.
 */
export async function deletePositionDraftsForUser(userId: string): Promise<void> {
  await db.delete(positionDrafts).where(eq(positionDrafts.userId, userId));
}
