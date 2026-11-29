import type { FinalGameOutcome, Side } from "@blindfold-chess/types";

/**
 * The side that won a finished game, from its author-perspective `result`
 * ("win" means the player won) and the side the player had — `null` for a
 * draw. The shared game's outcome label and OG card on the web and the
 * app's PGN result token all read the winner from here.
 */
export function winnerSide(
  result: FinalGameOutcome,
  playerColor: Side,
): Side | null {
  if (result === "draw") return null;
  if (result === "win") return playerColor;
  return playerColor === "white" ? "black" : "white";
}
