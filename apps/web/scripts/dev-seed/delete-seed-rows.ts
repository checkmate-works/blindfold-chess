import { inArray } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import type { chunks, games, positions, topicPosts } from '../../src/lib/db/schema';
import { feedItems } from '../../src/lib/db/schema';

/**
 * Delete the rows an earlier seed left, together with the feed entries that
 * point at them. `feed_items.entity_id` is a plain uuid column with no foreign
 * key, so those rows have to be deleted by hand or they outlive their entity;
 * what does have a foreign key cascades off the row itself.
 */
export async function deleteSeedRows(
  db: PostgresJsDatabase,
  table: typeof chunks | typeof games | typeof positions | typeof topicPosts,
  stale: readonly { id: string }[]
): Promise<void> {
  if (stale.length === 0) return;
  const ids = stale.map((row) => row.id);
  await db.delete(feedItems).where(inArray(feedItems.entityId, ids));
  await db.delete(table).where(inArray(table.id, ids));
}
