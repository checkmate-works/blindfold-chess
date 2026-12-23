import { type SQL, and, eq, exists, isNull, or } from 'drizzle-orm';
import 'server-only';

import { db } from '@/lib/db';
import { featuredMemoryPositions, featuredPuzzles, positions } from '@/lib/db/schema';
import type { PositionKind } from '@/lib/positions/kind';
import { isValidUUID } from '@/lib/validations/uuid';

/**
 * The `WHERE` on `positions` for the problem `id` of `kind` as the app offers
 * it to `viewerId`: a live one that an operator featured, or that the viewer
 * wrote. Without a viewer, only the featured set.
 *
 * Another member's problem that is not featured never matches: its title and
 * description pass no check when they are written, and the app shows of
 * another member only what does (apps/mobile/CLAUDE.md). The viewer's own is
 * their own content, which needs none.
 */
export function offeredProblemSql(kind: PositionKind, id: string, viewerId?: string): SQL {
  const featuredSet = kind === 'puzzle' ? featuredPuzzles : featuredMemoryPositions;
  const featured = exists(
    db
      .select({ positionId: featuredSet.positionId })
      .from(featuredSet)
      .where(eq(featuredSet.positionId, positions.id))
  );
  return and(
    eq(positions.id, id),
    eq(positions.type, kind),
    isNull(positions.deletedAt),
    viewerId === undefined ? featured : or(featured, eq(positions.userId, viewerId))
  ) as SQL;
}

/** The problem's own fields, or `null` when it is not one offered to `viewerId`. */
export async function readOfferedProblem(kind: PositionKind, id: string, viewerId?: string) {
  if (!isValidUUID(id)) return null;
  const [row] = await db
    .select({
      id: positions.id,
      title: positions.title,
      fen: positions.fen,
      description: positions.description,
    })
    .from(positions)
    .where(offeredProblemSql(kind, id, viewerId))
    .limit(1);
  return row ?? null;
}
