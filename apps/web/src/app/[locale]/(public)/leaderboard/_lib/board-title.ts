import { leaderboardBoardTitle } from '@blindfold-chess/features/challenge-records';

import type { LeaderboardModule } from './types';

/**
 * A board's name ("Legal Moves · Knight"), from the `leaderboard` namespace:
 * the module's name (`moduleFilter.<module>`) and, for a module with more
 * than one board, the setting's (`setting.<module>.<key>`). The mobile app
 * puts the two together with the same {@link leaderboardBoardTitle}.
 *
 * @param t - A translator for the `leaderboard` namespace.
 */
export function boardTitle(
  t: (key: string) => string,
  module: LeaderboardModule,
  key: string
): string {
  // leaderboard.moduleFilter.<LeaderboardModule>: leaderboard.moduleFilter.coordinate_quiz, leaderboard.moduleFilter.legal_moves, leaderboard.moduleFilter.square_colors, leaderboard.moduleFilter.diagonal_quiz, leaderboard.moduleFilter.board_symmetry, leaderboard.moduleFilter.route_planner
  const moduleName = t(`moduleFilter.${module}`);
  // leaderboard.setting.<LeaderboardModule>.<key>: leaderboard.setting.coordinate_quiz.white, leaderboard.setting.coordinate_quiz.black, leaderboard.setting.coordinate_quiz.random, leaderboard.setting.legal_moves.king, leaderboard.setting.legal_moves.queen, leaderboard.setting.legal_moves.rook, leaderboard.setting.legal_moves.bishop, leaderboard.setting.legal_moves.knight, leaderboard.setting.legal_moves.random, leaderboard.setting.route_planner.knight, leaderboard.setting.route_planner.bishop (LEADERBOARD_KEYS minus the default keys)
  return leaderboardBoardTitle(
    moduleName,
    key === 'default' ? null : t(`setting.${module}.${key}`)
  );
}
