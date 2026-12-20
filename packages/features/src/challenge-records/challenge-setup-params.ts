/**
 * The setup params that open a challenge on one leaderboard's board, so a
 * board's "Try This Challenge" starts the run that would land on it: coordinate
 * quiz's board orientation as `orientation`, legal moves' and route
 * planner's piece as `piece`. A module with a single board takes none.
 *
 * The web puts them in the challenge page's query string
 * (`buildChallengePath`); the mobile app passes them to the practice's setup
 * screen, which reads the same names.
 *
 * @param menu - The board's challenge menu (`coordinate_quiz`, …); an
 *   unknown one takes no params.
 * @param key - The board's leaderboard key (`white`, `knight`, `default`).
 */
export function challengeSetupParams(
  menu: string,
  key: string,
): { orientation?: string; piece?: string } {
  switch (menu) {
    case "coordinate_quiz":
      return { orientation: key };
    case "legal_moves":
    case "route_planner":
      return { piece: key };
    default:
      return {};
  }
}
