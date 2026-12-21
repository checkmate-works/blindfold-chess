import type {
  MobilePuzzle,
  MobileTitledPositionSummary,
} from '@blindfold-chess/features/mobile-api';
import { and, desc, eq, isNull } from 'drizzle-orm';
import 'server-only';

import { db, puzzleSolutions } from '@/lib/db';
import { getLikeCount } from '@/lib/db/like-queries';
import { featuredPuzzles, positions } from '@/lib/db/schema';
import { POSITION_LIKE_TARGET } from '@/lib/positions/like-actions';
import { getDailyPuzzle } from '@/lib/positions/queries';
import { isValidUUID } from '@/lib/validations/uuid';

/**
 * The puzzles the app offers: the Daily Puzzle and the rest of the featured
 * set — the ones the operators picked (`featured_puzzles`). The app does not
 * browse the whole user-submitted pool: everything it shows is curated, so
 * it carries no unmoderated user content (apps/mobile/CLAUDE.md). Comments
 * are left out for the same reason. A puzzle's page carries its like count,
 * which is the same for everyone; the like's own route (`puzzles/[id]/like`)
 * answers the viewer's like, and only that and the total. The
 * author is not a field of the puzzle, which is public: a registered member
 * reads it from `puzzles/[id]/author` (`problem-author.ts`), narrowed to
 * the checked names and avatar and to members they have not blocked.
 */
export type MobilePuzzleSummary = MobileTitledPositionSummary;

const LIVE_FEATURED = and(eq(positions.type, 'puzzle'), isNull(positions.deletedAt));

export async function listMobilePuzzles(): Promise<{
  daily: MobilePuzzleSummary | null;
  featured: MobilePuzzleSummary[];
}> {
  const [daily, featured] = await Promise.all([
    getDailyPuzzle(),
    db
      .select({ id: positions.id, title: positions.title, fen: positions.fen })
      .from(featuredPuzzles)
      .innerJoin(positions, eq(positions.id, featuredPuzzles.positionId))
      .where(LIVE_FEATURED)
      .orderBy(desc(featuredPuzzles.featuredAt)),
  ]);
  return {
    daily: daily ? { id: daily.id, title: daily.title, fen: daily.fen } : null,
    featured,
  };
}

/** Whether `id` is a puzzle the app offers (a live featured one). */
export async function isMobilePuzzle(id: string): Promise<boolean> {
  if (!isValidUUID(id)) return false;
  const [row] = await db
    .select({ id: positions.id })
    .from(featuredPuzzles)
    .innerJoin(positions, eq(positions.id, featuredPuzzles.positionId))
    .where(and(eq(featuredPuzzles.positionId, id), LIVE_FEATURED))
    .limit(1);
  return row !== undefined;
}

/**
 * A featured puzzle with its solution lines and its like count, or null if
 * it is not one.
 */
export async function getMobilePuzzle(id: string): Promise<MobilePuzzle | null> {
  if (!isValidUUID(id)) return null;
  const [row] = await db
    .select({
      id: positions.id,
      title: positions.title,
      fen: positions.fen,
      description: positions.description,
    })
    .from(featuredPuzzles)
    .innerJoin(positions, eq(positions.id, featuredPuzzles.positionId))
    .where(and(eq(featuredPuzzles.positionId, id), LIVE_FEATURED))
    .limit(1);
  if (!row) return null;
  const [solutions, likeCount] = await Promise.all([
    db
      .select({ solutionMoves: puzzleSolutions.solutionMoves })
      .from(puzzleSolutions)
      .where(eq(puzzleSolutions.positionId, id)),
    getLikeCount(POSITION_LIKE_TARGET, id),
  ]);
  return { ...row, solutions: solutions.map((s) => s.solutionMoves), likeCount };
}
