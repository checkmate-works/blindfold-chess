import { leaderboardPageOfRank } from "@blindfold-chess/features/challenge-records";
import { MODULE_TO_SLUG } from "@blindfold-chess/features/practice-registry";

import type { RankPeriod } from "./records-api";

/**
 * The web path of one challenge leaderboard
 * (`/leaderboard/score/<period>/<module-slug>/<key>`), for `openWebPage`.
 * The full board, with other players' names, lives only on the web: the
 * app shows no other user, so it links out instead of drawing the board.
 * `undefined` for a module the registry has no slug for, which has no page.
 *
 * With the player's `rank`, the path opens the board on the page that holds
 * it (`?page=N`), so a 60th-placed player lands on their own row instead of
 * the top of the board. Page 1 carries no query, the board's own URL.
 */
export function leaderboardPath(
  period: RankPeriod,
  module: string,
  key: string,
  rank?: number,
): string | undefined {
  const slug = (MODULE_TO_SLUG as Record<string, string>)[module];
  if (!slug) return undefined;
  const path = `/leaderboard/score/${period}/${slug}/${encodeURIComponent(key)}`;
  const page = rank === undefined ? 1 : leaderboardPageOfRank(rank);
  return page > 1 ? `${path}?page=${page}` : path;
}
