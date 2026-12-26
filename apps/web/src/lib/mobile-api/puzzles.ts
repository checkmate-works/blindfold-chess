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

import { readOfferedProblem } from './offered-problem';

/**
 * The puzzles the app offers: the Daily Puzzle and the rest of the featured
 * set — the ones the operators picked (`featured_puzzles`). The app does not
 * browse the whole user-submitted pool: everything it shows is curated, so
 * it carries no unmoderated user content (apps/mobile/CLAUDE.md). The one
 * addition is a member's own puzzles, which are read for them alone
 * (`own-problems.ts`, and `viewerId` below). The comments under a puzzle are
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

/** Whether `id` is a puzzle the app offers `viewerId`: a featured one, or their own. */
export async function isMobilePuzzle(id: string, viewerId?: string): Promise<boolean> {
  return (await readOfferedProblem('puzzle', id, viewerId)) !== null;
}

/**
 * A puzzle the app offers `viewerId` with its solution lines and its like
 * count, or null if it is not one (`offeredProblemSql`).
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
  return { ...row, solutions: solutions.map((s) => s.solutionMoves), likeCount };
}
