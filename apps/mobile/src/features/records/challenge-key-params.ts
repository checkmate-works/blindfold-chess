import { isBoardOrientation } from "@blindfold-chess/types";
import {
  ORIENTATION_FILTER_MENUS,
  PIECE_FILTER_MENUS,
} from "@blindfold-chess/features/challenge-records";
import { LEGAL_MOVES_PIECE_SELECTIONS } from "@blindfold-chess/features/legal-moves";

/**
 * The setup params that make My Records' "Take the Challenge" open on the
 * key the dashboard is filtered by, as the web's `buildChallengePath`
 * does: coordinate quiz's board orientation as `orientation`, legal moves'
 * piece as `piece`.
 *
 * Empty for a menu without a key filter and for a key the setup would not
 * accept, so the setup keeps the player's saved setting rather than being
 * handed a value it has to reject. Route planner's key is a piece too, but
 * My Records has no filter for it, so there is no key the player chose to
 * carry over.
 */
export function challengeKeyParams(
  menu: string | null,
  key: string | null,
): { orientation?: string; piece?: string } {
  if (menu === null || key === null) return {};
  const m = menu as Parameters<typeof ORIENTATION_FILTER_MENUS.has>[0];
  if (ORIENTATION_FILTER_MENUS.has(m) && isBoardOrientation(key)) {
    return { orientation: key };
  }
  if (
    PIECE_FILTER_MENUS.has(m) &&
    (LEGAL_MOVES_PIECE_SELECTIONS as readonly string[]).includes(key)
  ) {
    return { piece: key };
  }
  return {};
}
