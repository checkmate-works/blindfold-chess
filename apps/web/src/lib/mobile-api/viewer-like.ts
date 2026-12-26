import { type SQL, and, eq } from 'drizzle-orm';
import type { AnyPgColumn } from 'drizzle-orm/pg-core';
import 'server-only';

import { likes } from '@/lib/db/schema';

/** SQL: the viewer's like on the row of the outer query that `targetId` holds. */
export function viewerLikeSql(
  viewerId: string,
  targetType: (typeof likes.$inferSelect)['targetType'],
  targetId: AnyPgColumn
): SQL {
  return and(
    eq(likes.userId, viewerId),
    eq(likes.targetType, targetType),
    eq(likes.targetId, targetId)
  ) as SQL;
}
