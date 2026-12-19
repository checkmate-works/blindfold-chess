import type {
  MobileMemoryPosition,
  MobileTitledPositionSummary,
} from '@blindfold-chess/features/mobile-api';
import { and, desc, eq, isNull } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { getLikeCount } from '@/lib/db/like-queries';
import { featuredMemoryPositions, positions } from '@/lib/db/schema';
import { POSITION_LIKE_TARGET } from '@/lib/positions/like-actions';
import { isValidUUID } from '@/lib/validations/uuid';

/**
 * The position-memory problems the app offers: the featured set the
 * operators picked (`featured_memory_positions`), as `featured_puzzles` is
 * for puzzles. The app does not browse the whole user-submitted pool, so
 * everything it shows is curated and it carries no unmoderated user content
 * (apps/mobile/CLAUDE.md). Comments are left out for the same reason. A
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
 * A featured position-memory problem with its like count, or null if `id` is
 * not one.
 */
export async function getMobileMemoryPosition(id: string): Promise<MobileMemoryPosition | null> {
  const row = await readMemoryPositionRow(id);
  if (!row) return null;
  return { ...row, likeCount: await getLikeCount(POSITION_LIKE_TARGET, id) };
}

async function readMemoryPositionRow(id: string) {
  if (!isValidUUID(id)) return null;
  const [row] = await db
    .select({
      id: positions.id,
      title: positions.title,
      fen: positions.fen,
      description: positions.description,
    })
    .from(featuredMemoryPositions)
    .innerJoin(positions, eq(positions.id, featuredMemoryPositions.positionId))
    .where(and(eq(featuredMemoryPositions.positionId, id), LIVE_MEMORY))
    .limit(1);
  return row ?? null;
}

/** Whether `id` is a position-memory problem the app offers. */
export async function isMobileMemoryPosition(id: string): Promise<boolean> {
  return (await readMemoryPositionRow(id)) !== null;
}
