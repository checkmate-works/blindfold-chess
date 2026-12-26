import { challengeResults } from './schema';

/** What a list of a member's challenge results shows of each. */
export const challengeResultRowColumns = {
  id: challengeResults.id,
  menuType: challengeResults.menuType,
  leaderboardKey: challengeResults.leaderboardKey,
  score: challengeResults.score,
  incorrectAnswers: challengeResults.incorrectAnswers,
  timeTaken: challengeResults.timeTaken,
  createdAt: challengeResults.createdAt,
};
