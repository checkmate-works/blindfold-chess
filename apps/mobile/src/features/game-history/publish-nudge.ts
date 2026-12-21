/**
 * Which saved game to suggest publishing, and the rank publishing it would
 * earn: the play tab's catch-all for wins that never counted toward a rank,
 * with the same rules as the web's `PublishNudgeBanner` on `/games`.
 *
 * @description
 * A signed-in player's win is graded from its result report the moment it
 * ends, but some qualifying wins were never reported with that evidence:
 * ones played signed out (the finish sheet names the rank and offers
 * sign-up, with no hand-off after it), and ones won before the app kept
 * the evidence. Publishing still grades a game, and ranks are granted
 * independently (a game can promote a player past ranks they lack), so
 * publishing one promotes the player on the spot. The nudge offers that as
 * a way to count the game, not as the way ranks are earned.
 *
 * The rules are the web's; each is on the function that applies it.
 *
 * What the player holds is read from the account's highest rank, which the
 * dojo reads as covering every rank below it (`rankStanding`); the web asks
 * the server for the exact set. The two differ only for ranks granted out
 * of order below the highest, where the app then stays silent rather than
 * promising a rank the player may hold.
 */
import {
  gameWinQualification,
  type GuestPromotionQualification,
} from "@blindfold-chess/features/dojo-journey";
import {
  rankStanding,
  type RankSlug,
} from "@blindfold-chess/features/dojo-ranks";

import { canPublishGame } from "../shared-games/publish-api";
import type { SavedGame } from "./game-history";

/** The game to suggest and the rank its publication would grant. */
export type PublishNudge = {
  readonly gameId: string;
  readonly rank: GuestPromotionQualification;
};

/**
 * The rank requirement `game` would satisfy were it published now, or null
 * when it cannot be published or meets neither 1kyu's nor 1dan's.
 *
 * Graded with `gameWinQualification`, the predicates the server grades a
 * published win with, over what a publication sends. A copy of the rules
 * here could promise a rank the server would then decline.
 */
export function publishQualificationOf(
  game: SavedGame,
): GuestPromotionQualification | null {
  if (!canPublishGame(game) || game.result !== "win") return null;
  return gameWinQualification({
    playSettings: game.playSettings,
    playSettingsLog: game.playSettingsLog,
    operationLogs: game.operationLogs,
    operationTotals: game.operationTotals,
    startingFen: game.startingFen,
    setupPlies: game.setupPlies ?? null,
  });
}

/**
 * The best game to publish: the most recently played one that meets 1dan,
 * else the most recently played one that meets 1kyu. `games` is in the
 * stored order, which every save keeps the last played first.
 */
export function bestPublishableGame(
  games: readonly SavedGame[],
): { gameId: string; qualification: GuestPromotionQualification } | null {
  let best: {
    gameId: string;
    qualification: GuestPromotionQualification;
  } | null = null;
  for (const game of games) {
    const qualification = publishQualificationOf(game);
    if (qualification === "1dan") return { gameId: game.id, qualification };
    if (qualification) best ??= { gameId: game.id, qualification };
  }
  return best;
}

/**
 * The rank a game meeting `qualification` would grant a player whose
 * highest rank is `highest`, or null for none: never a rank the player
 * already holds. A win graded from its result report already granted its
 * rank, so this also keeps such a game out.
 *
 * A 1dan game also meets 1kyu's looser bar, hence the fall back to 1kyu.
 * Under `rankStanding` holding 1dan covers 1kyu, so that branch is reached
 * only should the reading of the highest rank change; it is kept so the
 * rule reads as the web's does.
 */
export function promotionTarget(
  qualification: GuestPromotionQualification,
  highest: RankSlug | undefined,
): GuestPromotionQualification | null {
  const holds = (rank: RankSlug) => rankStanding(rank, highest) === "achieved";
  if (qualification === "1dan") {
    if (!holds("1dan")) return "1dan";
    return holds("1kyu") ? null : "1kyu";
  }
  return holds("1kyu") ? null : "1kyu";
}

/**
 * What the play tab suggests publishing, or null for nothing.
 *
 * `member` is the member who could be promoted, with their highest rank,
 * or null when there is none or it is not known yet: the caller decides
 * that from the account, so this stays a pure function of what it is
 * given.
 */
export function publishNudgeOf(
  games: readonly SavedGame[],
  member: { readonly highest: RankSlug | undefined } | null,
): PublishNudge | null {
  if (member === null) return null;
  const best = bestPublishableGame(games);
  if (best === null) return null;
  const rank = promotionTarget(best.qualification, member.highest);
  return rank === null ? null : { gameId: best.gameId, rank };
}
