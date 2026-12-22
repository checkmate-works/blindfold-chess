import { type SQL, asc, desc, sql } from 'drizzle-orm';

/**
 * The leaderboard tie-break rule: best = highest score, then fewest
 * incorrect answers, then fastest time. Everything that asks which result is
 * better in SQL sorts by exactly this rule: the leaderboards and rank
 * lookups, a run's comparison with the player's earlier best, the best
 * rewritten after a removal, the monthly badges and the admin list.
 *
 * It is stated twice, for the Drizzle builder queries (this function) and for
 * the raw-SQL ones ({@link bestScoreOrderSql}); a change to the rule must
 * update both. Rows equal on all three columns are tied: a caller that needs
 * a stable order between them appends its own last key.
 */
export function byBestScore(cols: {
  score: Parameters<typeof desc>[0];
  incorrectAnswers: Parameters<typeof asc>[0];
  timeTaken: Parameters<typeof asc>[0];
}): SQL[] {
  return [desc(cols.score), asc(cols.incorrectAnswers), asc(cols.timeTaken)];
}

/**
 * Raw-SQL twin of {@link byBestScore}, over unqualified `score`,
 * `incorrect_answers` and `time_taken` columns.
 */
export function bestScoreOrderSql(): SQL {
  return sql`score DESC, incorrect_answers ASC, time_taken ASC`;
}
