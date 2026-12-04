import { sql } from 'drizzle-orm';

import type { ChallengeScore } from './challenge-best-score';
import { challengeBestScores } from './schema';
import type { DbTx } from './types';

/**
 * Write `row` as the all-time best for its user / menu / leaderboard key,
 * unless a stored best is at least as good.
 *
 * "Better" is the leaderboard's tuple order — higher score, then fewer
 * incorrect answers, then faster time — the same rule
 * `detectScoreImprovement` states in TypeScript. It is evaluated by the
 * database in the conflict clause, so two transactions writing the same key
 * settle on the better row whichever commits last, without either having
 * locked a row that did not exist yet.
 */
export async function upsertBestScoreIfBetter(
  tx: DbTx,
  row: ChallengeScore & {
    userId: string;
    menuType: string;
    leaderboardKey: string;
    achievedAt: Date;
  }
): Promise<void> {
  await tx
    .insert(challengeBestScores)
    .values(row)
    .onConflictDoUpdate({
      target: [
        challengeBestScores.userId,
        challengeBestScores.menuType,
        challengeBestScores.leaderboardKey,
      ],
      set: {
        score: sql`EXCLUDED.score`,
        incorrectAnswers: sql`EXCLUDED.incorrect_answers`,
        timeTaken: sql`EXCLUDED.time_taken`,
        achievedAt: sql`EXCLUDED.achieved_at`,
        updatedAt: sql`now()`,
      },
      setWhere: sql`(
        EXCLUDED.score,
        -EXCLUDED.incorrect_answers,
        -EXCLUDED.time_taken
      ) > (
        ${challengeBestScores.score},
        -${challengeBestScores.incorrectAnswers},
        -${challengeBestScores.timeTaken}
      )`,
    });
}
