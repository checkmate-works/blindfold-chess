/**
 * Publish Nudge (公開のおすすめ): which finished game a player is invited to
 * publish, and the rank its publication would grant.
 *
 * @description
 * Publishing a won game grades it, so a win that never counted toward a rank
 * (played signed out, or before the evidence was kept) can still promote its
 * player. The web's `/games` and `/dojo` and the app's play tab offer that,
 * and both answer from here, so that one player is never promised different
 * ranks by the two. Each supplies what only it knows: the games it holds and
 * which of them can be published, and which ranks the player has.
 */
import type { RankSlug } from "../dojo-ranks/ranks";
import type { GuestPromotionQualification } from "./guest-promotion";

/**
 * The best game to publish: the most recently played one that meets 1dan,
 * else the most recently played one that meets 1kyu, else null.
 *
 * `games` is in order of play, the latest first. `qualificationOf` says
 * which requirement a game would meet were it published now, and null for
 * one that cannot be published or meets neither.
 */
export function bestGameToPublish<Game extends { readonly id: string }>(
  games: readonly Game[],
  qualificationOf: (game: Game) => GuestPromotionQualification | null,
): { gameId: string; qualification: GuestPromotionQualification } | null {
  let best: ReturnType<typeof bestGameToPublish> = null;
  for (const game of games) {
    const qualification = qualificationOf(game);
    if (qualification === "1dan") return { gameId: game.id, qualification };
    if (qualification) best ??= { gameId: game.id, qualification };
  }
  return best;
}

/**
 * The rank that publishing a game meeting `qualification` would grant, or
 * null for none: never a rank the player holds, by `holds`. A win graded
 * from its result report already granted its rank, so this also keeps such a
 * game out.
 *
 * Ranks are granted independently of each other, so a rank the player lacks
 * is a true promise even to one with no rank at all. A 1dan game also meets
 * 1kyu's looser bar, hence the fall back to 1kyu. Both are graded in the same
 * pass, so holding 1dan without 1kyu takes a grant made by hand or a grading
 * that failed halfway.
 */
export function publishPromotionTarget(
  qualification: GuestPromotionQualification,
  holds: (rank: RankSlug) => boolean,
): GuestPromotionQualification | null {
  if (qualification === "1dan" && !holds("1dan")) return "1dan";
  return holds("1kyu") ? null : "1kyu";
}
