import type {
  MobileMemoryPosition,
  MobileTitledPositionSummary,
} from '@blindfold-chess/features/mobile-api';
import { and, desc, eq, isNull } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { getLikeCount } from '@/lib/db/like-queries';
import { featuredMemoryPositions, positions } from '@/lib/db/schema';
import { timestampToIso } from '@/lib/db/timestamp-iso';
import { POSITION_LIKE_TARGET } from '@/lib/positions/like-actions';

import { readOfferedProblem } from './offered-problem';

/**
 * The position-memory problems the app offers everyone: the featured set the
 * operators picked (`featured_memory_positions`), as `featured_puzzles` is
 * for puzzles. What members submitted is for registered members, once its
 * text passed the check: the list is `problem-catalog.ts`, and `viewerId`
 * below opens one of its problems, or the viewer's own. The
 * comments under a problem have a route of their own, for registered members
 * and once their text is checked (`problem-comments.ts`). A
 * problem's page carries its like count, which is the same for everyone; the
 * like route answers the viewer's like, and only that and the total. The
 * author is not
 * a field of the problem, which is public: a registered member reads it from
 * `position-memory/[id]/author` (`problem-author.ts`), narrowed to the
 * checked names and avatar and to members they have not blocked.
 */
export type MobileMemoryPositionSummary = MobileTitledPositionSummary;

const LIVE_MEMORY = and(eq(positions.type, 'memory'), isNull(positions.deletedAt));

/** The featured set, newest feature first. */
export async function listMobileMemoryPositions(): Promise<{
  featured: MobileMemoryPositionSummary[];
}> {
  const featured = await db
    .select({ id: positions.id, title: positions.title, fen: positions.fen })
    .from(featuredMemoryPositions)
    .innerJoin(positions, eq(positions.id, featuredMemoryPositions.positionId))
    .where(LIVE_MEMORY)
    .orderBy(desc(featuredMemoryPositions.featuredAt));
  return { featured };
}

/**
 * A position-memory problem the app offers `viewerId`
 * (`offeredProblemsSql`) with its like count and the time of its last edit,
 * or null if `id` is not one.
 */
export async function getMobileMemoryPosition(
  id: string,
  viewerId?: string
): Promise<MobileMemoryPosition | null> {
  const row = await readOfferedProblem('memory', id, viewerId);
  if (!row) return null;
  return {
    ...row,
    lastEditedAt: timestampToIso(row.lastEditedAt),
    likeCount: await getLikeCount(POSITION_LIKE_TARGET, id),
  };
}

/** Whether `id` is a position-memory problem the app offers `viewerId`. */
export async function isMobileMemoryPosition(id: string, viewerId?: string): Promise<boolean> {
  return (await readOfferedProblem('memory', id, viewerId)) !== null;
}
