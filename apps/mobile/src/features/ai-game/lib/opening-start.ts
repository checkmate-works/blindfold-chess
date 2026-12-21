import {
  getFenAfterMoves,
  getStartingFen,
  isBlackToMoveFromFen,
  parsePgn,
} from "@blindfold-chess/features/chess-core";
import type { ChessOpeningSeed } from "@blindfold-chess/features/openings";
import type { Side } from "@blindfold-chess/types";

import { type AiGameStartParams, encodeStartParams } from "./start-params";

/** The setup screen's params for a game played on from an opening's line. */
export type OpeningSetupParams = AiGameStartParams & { color: Side };

/**
 * The setup screen's params for an opening: its line as the moves already
 * on the board, and the colour the player starts with.
 *
 * The colour is the side that played the line's last move, the web's rule
 * (`isBlackOpening`): an opening is chosen for the side that plays it, and
 * the engine answers it with the next move. After the line White to move
 * means Black played last, so the player is Black; Black to move, White.
 * It is only the setup screen's starting choice, and the player can change it
 * there.
 *
 * @returns `null` when the line does not parse: there is no start to give,
 *   and opening the standard game in its place would not be what was chosen.
 *   No opening in `CHESS_OPENINGS` does this today (the tests play every one).
 */
export function openingSetupParams(
  opening: Pick<ChessOpeningSeed, "pgn">,
): OpeningSetupParams | null {
  const parsed = parsePgn(opening.pgn);
  if (!parsed.ok || parsed.value.length === 0) return null;
  const moves = parsed.value;
  const after = getFenAfterMoves(getStartingFen(), moves);
  return {
    ...encodeStartParams({ moves }),
    color: isBlackToMoveFromFen(after) ? "white" : "black",
  };
}

/**
 * The openings that match a search, in the list's own order (`sortOrder`).
 *
 * A query matches, ignoring case, anywhere in the name shown in the app's
 * language, the English name, the ECO code or the slug: a player who knows
 * an opening by its English name or its code finds it whatever language
 * the app is in. A blank query keeps every opening.
 *
 * @param displayName - The opening's name in the app's language
 *   (`openingDisplayName` with the current locale).
 */
export function searchOpenings(
  openings: readonly ChessOpeningSeed[],
  query: string,
  displayName: (opening: ChessOpeningSeed) => string,
): ChessOpeningSeed[] {
  const q = query.trim().toLowerCase();
  const matches = q
    ? openings.filter((opening) =>
        [
          displayName(opening),
          opening.name,
          opening.ecoCode,
          opening.slug,
        ].some((text) => text.toLowerCase().includes(q)),
      )
    : [...openings];
  return matches.sort((a, b) => a.sortOrder - b.sortOrder);
}
