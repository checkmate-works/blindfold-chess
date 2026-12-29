import type {
  MobilePuzzle,
  MobileTitledPositionSummary,
} from '@blindfold-chess/features/mobile-api';
import { and, desc, eq, isNull } from 'drizzle-orm';
import 'server-only';

import { db, puzzleSolutions } from '@/lib/db';
import { getLikeCount } from '@/lib/db/like-queries';
import { featuredPuzzles, positions } from '@/lib/db/schema';
import { timestampToIso } from '@/lib/db/timestamp-iso';
import { POSITION_LIKE_TARGET } from '@/lib/positions/like-actions';
import { getDailyPuzzle } from '@/lib/positions/queries';

import { readOfferedProblem } from './offered-problem';

/**
 * The puzzles the app offers everyone: the Daily Puzzle and the rest of the
 * featured set — the ones the operators picked (`featured_puzzles`). What
 * members submitted is for registered members, once its text passed the
 * check: the list is `problem-catalog.ts`, and `viewerId` below opens one of
 * its puzzles, or the viewer's own. The comments under a puzzle are
 * not a field of it either: a registered member reads them from their own
 * route, once their text is checked (`problem-comments.ts`). A puzzle's page carries its like count,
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

/** Whether `id` is a puzzle the app offers `viewerId` (`offeredProblemsSql`). */
export async function isMobilePuzzle(id: string, viewerId?: string): Promise<boolean> {
  return (await readOfferedProblem('puzzle', id, viewerId)) !== null;
}

/**
 * A puzzle the app offers `viewerId` with its solution lines, its like count
 * and the time of its last edit, or null if it is not one (`offeredProblemSql`).
 */
export async function getMobilePuzzle(id: string, viewerId?: string): Promise<MobilePuzzle | null> {
  const row = await readOfferedProblem('puzzle', id, viewerId);
  if (!row) return null;
  const [solutions, likeCount] = await Promise.all([
    db
      .select({ solutionMoves: puzzleSolutions.solutionMoves })
      .from(puzzleSolutions)
      .where(eq(puzzleSolutions.positionId, id)),
    getLikeCount(POSITION_LIKE_TARGET, id),
  ]);
  return {
    ...row,
    lastEditedAt: timestampToIso(row.lastEditedAt),
    solutions: solutions.map((s) => s.solutionMoves),
    likeCount,
  };
}
