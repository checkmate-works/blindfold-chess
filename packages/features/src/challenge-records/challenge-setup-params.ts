import { isBoardOrientation } from "@blindfold-chess/types";

// From the files that hold only the keys: the modules' own barrels bring
// their question generators, and with them chess.js, into every client
// component that uses this package.
import { LEGAL_MOVES_PIECE_SELECTIONS } from "../legal-moves/piece-selections";
import { ROUTE_PLANNER_CHALLENGE_PIECES } from "../route-planner/challenge-pieces";

/**
 * The setup params that open a challenge on one leaderboard key: coordinate
 * quiz's board orientation as `orientation`, legal moves' and route planner's
 * piece as `piece`. A ranking's "Try This Challenge" starts the run that
 * would land on it, My Records' "Take the Challenge" the run its filter
 * shows, and a rank requirement the run it asks for.
 *
 * Empty for a module with a single board, for no key, and for a key the setup
 * would not accept, so the setup keeps the player's saved setting rather than
 * being handed a value it has to reject.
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
  menu: string | null,
  key: string | null,
): { orientation?: string; piece?: string } {
  if (key === null) return {};
  switch (menu) {
    case "coordinate_quiz":
      return isBoardOrientation(key) ? { orientation: key } : {};
    case "legal_moves":
      return (LEGAL_MOVES_PIECE_SELECTIONS as readonly string[]).includes(key)
        ? { piece: key }
        : {};
    case "route_planner":
      return Object.hasOwn(ROUTE_PLANNER_CHALLENGE_PIECES, key)
        ? { piece: key }
        : {};
    default:
      return {};
  }
}
